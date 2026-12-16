/**
 * TSANetSync - brings TSANet's collaboration requests into ServiceNow.
 *
 * The scheduled job "TSANet Connect - sync requests" runs it. Each run reads every request
 * updated since the last successful run (less x_2256809_connect.sync.overlap_minutes; the first
 * run goes back x_2256809_connect.sync.lookback_days) and stores each one through
 * TSANetCaseStore. A TSANet Case with no case yet is linked to the case in the host table whose
 * number matches our case number on the request. The sync never changes the case itself.
 * TSANetWebhook stores the request each webhook delivery names through storeOne, the same way.
 */
var TSANetSync = Class.create();
TSANetSync.prototype = {
    SCOPE: 'x_2256809_connect',
    LAST_SUCCESS: 'sync.last_success',
    // Registered in tsanet-inbound-event.now.ts.
    INBOUND_EVENT: 'x_2256809_connect.case.inbound',

    initialize: function(client, store) {
        this.client = client || new TSANetClient();
        this.store = store || new TSANetCaseStore();
    },

    /** One sync run. Returns its counts, or { error } when TSANet couldn't be read. */
    run: function() {
        var started = new GlideDateTime();
        var requests;
        try {
            // The raw answer, not listRequests(), which turns an empty body into []: an empty answer must
            // not read as "nothing new", or the window would move past requests TSANet never sent.
            requests = this.client.request('GET', '/v2/collaboration-requests/list', { updatedAfter: this._since() });
        } catch (e) {
            // Nothing stored, the last-success time doesn't move: the next run reads the same window again.
            gs.error('[TSANet] Sync could not read requests from TSANet: ' + e.message);
            return { error: e.message };
        }
        if (!Array.isArray(requests)) {
            gs.error('[TSANet] Sync got an empty answer or one that is not a list of requests; nothing was stored');
            // The call itself succeeded, so the client logged nothing; this row is the only trace of the failed run in the transaction log.
            // (A thrown read needs no row here: the client already logged it as FAILED.)
            new TSANetLog().write({ operation: 'Sync', result: 'FAILED', message: 'Unexpected answer: not a list of requests',
                durationMs: new Date().getTime() - started.getNumericValue() });
            return { error: 'unexpected answer' };
        }

        // The poll logs a bad entry in the host tables setting, once per run.
        var hosts = new TSANetHostRecords(true);
        // The first sync brings in requests from before the app was set up, so it notifies nobody.
        var quiet = !this._prop(this.LAST_SUCCESS, '');
        var counts = { read: requests.length, inserted: 0, updated: 0, unchanged: 0, failed: 0 };
        requests.forEach(function(request) {
            // One bad request is skipped; the rest of the run goes on.
            try {
                var stored = this.storeOne(request, hosts, quiet);
                counts[stored.inserted ? 'inserted' : stored.updated ? 'updated' : 'unchanged']++;
            } catch (e) {
                counts.failed++;
                gs.error('[TSANet] Sync skipped request ' + (request && request.token) + ': ' + e.message);
            }
        }, this);

        // A skipped request is read again on the next run, so the window only moves when none failed.
        if (!counts.failed)
            gs.setProperty(this.SCOPE + '.' + this.LAST_SUCCESS, started.getValue());
        // A run that found nothing new leaves no row, so the regular poll doesn't fill the log.
        if (counts.inserted || counts.updated || counts.failed) {
            gs.info('[TSANet] Sync: ' + JSON.stringify(counts));
            new TSANetLog().write({ operation: 'Sync', result: counts.failed ? 'FAILED' : 'SUCCESS', message: JSON.stringify(counts),
                durationMs: new Date().getTime() - started.getNumericValue() });
        }
        return counts;
    },

    /**
     * Stores one request from TSANet (the poll's list, or a webhook's fetch), linked to its case by case
     * number in the allowed host tables (hosts, a TSANetHostRecords; a new one when not given). A new inbound request
     * notifies the chosen group, unless quiet. Returns TSANetCaseStore.upsert's result; throws
     * when the request can't be stored completely.
     */
    storeOne: function(request, hosts, quiet) {
        if (hosts === undefined)
            hosts = new TSANetHostRecords();
        // The token is what makes a request one record; without it the request can't be stored safely.
        if (!request || !request.token)
            throw new Error('The request has no token');
        var stored = this.store.upsert(request, this._hostFor(request, hosts));
        if (!stored)
            throw new Error('The request could not be stored');
        // Before the throw below: on the next run the request is no longer new.
        if (stored.inserted && !quiet)
            this._notifyInbound(stored.sysId);
        // A failure, so the poll's window doesn't move and its next run stores the rest.
        if (stored.childFailed)
            throw new Error('Not all of the request\'s notes and responses could be stored');
        return stored;
    },

    /**
     * Queues the event that tells the group in notify.inbound_group about a new request, if it is inbound
     * and still open. Never throws: the request is stored, and a notification must not make that fail.
     */
    _notifyInbound: function(caseSysId) {
        try {
            var name = String(this._prop('notify.inbound_group', '')).trim();
            var gr = new GlideRecord('x_2256809_connect_case');
            if (!name || !gr.get(caseSysId) || gr.getValue('direction') != 'INBOUND' || gr.getValue('status') != 'OPEN')
                return;
            var group = new GlideRecord('sys_user_group');
            group.addActiveQuery();
            group.addQuery('name', name);
            group.setLimit(1);
            group.query();
            if (!group.next()) {
                gs.error('[TSANet] Nobody was notified about ' + gr.getValue('number') + ': no active group is named "' + name + '" (x_2256809_connect.notify.inbound_group)');
                return;
            }
            gr.setValue('open_path', this._openPath(caseSysId));
            gr.update();
            // The email takes the group (parm1). A bell message reaches only users, so it takes the members
            // (parm2), at most 100 an event, which fits the parameter's 4000 characters; more events carry the
            // rest, without the group, so the email still goes out once.
            var members = this._members(group.getUniqueValue());
            for (var i = 0; i == 0 || i < members.length; i += 100)
                gs.eventQueue(this.INBOUND_EVENT, gr, i == 0 ? group.getUniqueValue() : '', members.slice(i, i + 100).join(','));
        } catch (e) {
            gs.error('[TSANet] Could not notify about a new request: ' + e.message);
        }
    },

    /** Where notifications open the request, from notify.open_in: a workspace route, or the classic form. */
    _openPath: function(caseSysId) {
        var route = this._prop('notify.open_in', 'cwf/agent');
        if (route == 'classic')
            return 'x_2256809_connect_case.do?sys_id=' + caseSysId;
        return 'now/' + (route == 'sow' ? 'sow' : 'cwf/agent') + '/record/x_2256809_connect_case/' + caseSysId;
    },

    /** The sys_ids of the group's active members. */
    _members: function(groupSysId) {
        var ids = [];
        var member = new GlideRecord('sys_user_grmember');
        member.addQuery('group', groupSysId);
        member.addQuery('user.active', true);
        member.query();
        while (member.next())
            ids.push(member.getValue('user'));
        return ids;
    },

    /** updatedAfter for this run, as the API wants it: YYYY-MM-DDTHH:MM:SSZ in UTC. */
    _since: function() {
        var since;
        var last = this._prop(this.LAST_SUCCESS, '');
        if (last) {
            since = new GlideDateTime(last);
            since.addSeconds(-60 * parseInt(this._prop('sync.overlap_minutes', '10'), 10));
        } else {
            since = new GlideDateTime();
            since.addDaysUTC(-parseInt(this._prop('sync.lookback_days', '30'), 10));
        }
        return since.getValue().replace(' ', 'T') + 'Z';
    },

    /**
     * The case or incident our case number on the request names (submitter for outbound, receiver for
     * inbound), in the allowed host tables. A table that doesn't exist here is skipped and logged by
     * TSANetHostRecords; with none left, TSANet Cases are stored without a case.
     */
    _hostFor: function(request, hosts) {
        var number = request.direction == 'INBOUND' ? request.receiverCaseNumber : request.submitterCaseNumber;
        return hosts.findByNumber(number);
    },

    _prop: function(name, dflt) {
        return gs.getProperty(this.SCOPE + '.' + name, dflt);
    },

    type: 'TSANetSync'
};
