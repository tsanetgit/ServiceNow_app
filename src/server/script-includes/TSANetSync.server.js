/**
 * TSANetSync - brings TSANet's collaboration requests into ServiceNow.
 *
 * The scheduled job "TSANet Connect - sync requests" runs it. Each run reads every request
 * updated since the last successful run (less x_2256809_connect.sync.overlap_minutes; the first
 * run goes back x_2256809_connect.sync.lookback_days) and stores each one through
 * TSANetCaseStore. A TSANet Case with no case yet is linked to the case in the host table whose
 * number matches our case number on the request. The sync never changes the case itself.
 * TSANetWebhook stores the request each webhook delivery names through storeOne, the same way.
 * With x_2256809_connect.inbound.create_host on, a new inbound request that links to no case gets a new one.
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
        // Like notifying, creating a case skips the first sync, which brings in requests from before the app was set up.
        if (stored.inserted && !quiet) {
            this._createHost(stored.sysId, hosts);
            this._notifyInbound(stored.sysId);
        }
        // A failure, so the poll's window doesn't move and its next run stores the rest.
        if (stored.childFailed)
            throw new Error('Not all of the request\'s notes and responses could be stored');
        return stored;
    },

    /**
     * Refresh from TSANet (#101): fetches the TSANet Case's request now and stores it through storeOne, as a
     * webhook delivery does, and writes one Refresh row. Returns storeOne's result; throws with the reason when
     * the request can't be fetched (nothing is stored then) or stored.
     */
    refresh: function(tsanetCase) {
        var started = new Date().getTime();
        var token = tsanetCase.getValue('token');
        var entry = { operation: 'Refresh', caseSysId: tsanetCase.getUniqueValue(), token: token };
        try {
            var request = this.client.getRequest(token);
            if (!request || request.token != token)
                throw new Error('TSANet did not return request ' + token);
            var stored = this.storeOne(request);
            entry.result = 'SUCCESS';
            entry.message = stored.updated ? 'Updated the TSANet Case' : 'No change';
            return stored;
        } catch (e) {
            entry.result = 'FAILED';
            entry.message = e.message;
            throw e;
        } finally {
            entry.durationMs = new Date().getTime() - started;
            new TSANetLog().write(entry);
        }
    },

    /**
     * Queues the event that tells the group in notify.inbound_group about a new request, if it is inbound
     * and still open. Never throws: the request is stored, and a notification must not make that fail.
     */
    _notifyInbound: function(caseSysId) {
        try {
            var gr = new GlideRecord('x_2256809_connect_case');
            if (!gr.get(caseSysId) || gr.getValue('direction') != 'INBOUND' || gr.getValue('status') != 'OPEN')
                return;
            var notify = new TSANetNotify();
            var group = notify.group(gr.getValue('number'));
            if (!group)
                return;
            gr.setValue('open_path', notify.openPath(caseSysId));
            gr.update();
            notify.queue(this.INBOUND_EVENT, gr, { recipient: group.getUniqueValue(), users: notify.members(group.getUniqueValue()) });
        } catch (e) {
            gs.error('[TSANet] Could not notify about a new request: ' + e.message);
        }
    },

    /**
     * Creates a case for a new inbound request and links it, when inbound.create_host is on, the request is
     * open with no case yet, and cases are allowed. Runs as the system: no agent is present. Never throws:
     * the request is stored, and an agent can still pick or create a case at Accept.
     */
    _createHost: function(caseSysId, hosts) {
        var tsanetCase = new GlideRecord('x_2256809_connect_case');
        try {
            if (this._prop('inbound.create_host', 'false') != 'true' || !tsanetCase.get(caseSysId) ||
                tsanetCase.getValue('direction') != 'INBOUND' || tsanetCase.getValue('status') != 'OPEN' ||
                tsanetCase.getValue('host_record'))
                return;
            if (!hosts.allows(hosts.CASE_TABLE))
                throw new Error('cases are not allowed in the host tables setting');
            var gr = new GlideRecord(hosts.CASE_TABLE);
            gr.initialize();
            hosts.fillCase(gr, tsanetCase);
            var sysId = gr.insert();
            if (!sysId)
                throw new Error('the insert was refused');
            // If an agent linked a case first, that one stays; this one is left unlinked.
            var linked = this.store.linkHost(caseSysId, sysId);
            if (linked != sysId)
                gs.warn('[TSANet] Case ' + gr.getValue('number') + ' was created for ' + tsanetCase.getValue('number') +
                    (linked ? ', but another case was linked first' : ', but it could not be linked'));
        } catch (e) {
            gs.error('[TSANet] Could not create a case for ' + tsanetCase.getValue('number') + ': ' + e.message);
        }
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
