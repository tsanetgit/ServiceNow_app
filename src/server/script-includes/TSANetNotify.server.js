/**
 * TSANetNotify - who is told about TSANet activity, and where the message opens (#81).
 *
 * It only queues events; ServiceNow's own notifications listen to them, so an admin can change or switch
 * them off. TSANetSync uses it for new inbound requests; business rules use it for the partner's notes,
 * answers and closes.
 */
var TSANetNotify = Class.create();
TSANetNotify.prototype = {
    SCOPE: 'x_2256809_connect',
    // Registered in tsanet-note-inbound-event.now.ts.
    NOTE_EVENT: 'x_2256809_connect.note.inbound',
    // A note written this soon after a partner action is the note TSANet writes with it ("Case created.",
    // "Case accepted.", "Case has been closed by ..."), which that action's notification already covers.
    ACTION_SECONDS: 60,
    // Registered in tsanet-partner-answer-events.now.ts.
    RESPONSE_EVENT: 'x_2256809_connect.response.inbound',
    CLOSED_EVENT: 'x_2256809_connect.case.closed',
    // The answers only the partner can give, by the request's direction: on a request we sent, the partner
    // accepts, rejects or asks for information; on one they sent, the partner sends the information we asked for.
    PARTNER_RESPONSES: {
        OUTBOUND: ['APPROVAL', 'INFORMATION_REQUEST', 'REJECTION'],
        INBOUND: ['INFORMATION_RESPONSE']
    },

    /**
     * Tells the owner of the linked case or incident about a note the partner added, unless TSANet wrote it
     * before today (an old note brought in by a sync) or with a partner action (_actionNote).
     */
    partnerNote: function(note) {
        var self = this;
        this._tell(this.NOTE_EVENT, note, note.getValue('tsanet_case'), 'a partner note', function(tsanetCase) {
            return note.getValue('direction') == 'INBOUND' && self._today(note.getValue('tsanet_created')) &&
                !self._actionNote(note, tsanetCase);
        });
    },

    /** Tells the owner about the partner's answer (PARTNER_RESPONSES), unless TSANet wrote it before today. */
    partnerResponse: function(response) {
        var self = this;
        this._tell(this.RESPONSE_EVENT, response, response.getValue('tsanet_case'), 'a partner answer', function(tsanetCase) {
            var types = self.PARTNER_RESPONSES[tsanetCase.getValue('direction')] || [];
            return types.indexOf(response.getValue('type')) >= 0 && self._today(response.getValue('tsanet_created'));
        });
    },

    /**
     * Tells the owner that a request the partner sent was closed. Only the submitting side can close, so it was
     * the partner, or TSANet after 30 days without activity. A close picked up after today notifies nobody.
     */
    partnerClosed: function(tsanetCase) {
        var self = this;
        this._tell(this.CLOSED_EVENT, tsanetCase, tsanetCase.getUniqueValue(), 'a closed request', function() {
            return tsanetCase.getValue('direction') == 'INBOUND' && tsanetCase.getValue('status') == 'CLOSED' &&
                self._today(tsanetCase.getValue('tsanet_updated'));
        });
    },

    /**
     * Queues eventName on the record for the TSANet Case's recipients, when wanted(tsanetCase) says so. Nobody
     * is told before the first sync after an install has finished (the first sync notifies nobody). Never
     * throws: the record is stored, and a notification must not make that fail.
     */
    _tell: function(eventName, record, caseSysId, what, wanted) {
        try {
            if (!gs.getProperty(this.SCOPE + '.sync.last_success', ''))
                return;
            var tsanetCase = new GlideRecord('x_2256809_connect_case');
            if (!tsanetCase.get(caseSysId) || !wanted(tsanetCase))
                return;
            var to = this.recipients(tsanetCase);
            if (!to)
                return;
            // Saved only when it changed: the close rule runs on this record's own update.
            var path = this.openPath(tsanetCase.getUniqueValue());
            if (tsanetCase.getValue('open_path') != path) {
                tsanetCase.setValue('open_path', path);
                tsanetCase.update();
            }
            this.queue(eventName, record, to);
        } catch (e) {
            gs.error('[TSANet] Could not notify about ' + what + ': ' + e.message);
        }
    },

    /**
     * Who is told about activity on a TSANet Case, as { recipient, users }: the owner (Assigned to) of its
     * linked case or incident; else the group in notify.inbound_group and its members; null when neither.
     */
    recipients: function(tsanetCase) {
        var hostId = tsanetCase.getValue('host_record');
        var host = hostId ? new TSANetHostRecords().linked(hostId, false) : null;
        var owner = host ? host.getValue('assigned_to') : '';
        if (owner)
            return { recipient: owner, users: [owner] };
        var group = this.group(tsanetCase.getValue('number'));
        return group ? { recipient: group.getUniqueValue(), users: this.members(group.getUniqueValue()) } : null;
    },

    /** The active group named in notify.inbound_group; null when none is set, or none matches (logged). */
    group: function(number) {
        var name = String(gs.getProperty(this.SCOPE + '.notify.inbound_group', '')).trim();
        if (!name)
            return null;
        var group = new GlideRecord('sys_user_group');
        group.addActiveQuery();
        group.addQuery('name', name);
        group.setLimit(1);
        group.query();
        if (group.next())
            return group;
        gs.error('[TSANet] Nobody was notified about ' + number + ': no active group is named "' + name + '" (x_2256809_connect.notify.inbound_group)');
        return null;
    },

    /**
     * Queues the event on the record: the email takes the recipient (parm1). A bell message reaches only users,
     * so it takes them (parm2), at most 100 an event, which fits the parameter's 4000 characters; more events
     * carry the rest, without the recipient, so the email still goes out once.
     */
    queue: function(eventName, gr, to) {
        for (var i = 0; i == 0 || i < to.users.length; i += 100)
            gs.eventQueue(eventName, gr, i == 0 ? to.recipient : '', to.users.slice(i, i + 100).join(','));
    },

    /** Where notifications open the request, from notify.open_in: a workspace route, or the classic form. */
    openPath: function(caseSysId) {
        var route = gs.getProperty(this.SCOPE + '.notify.open_in', 'cwf/agent');
        if (route == 'classic')
            return 'x_2256809_connect_case.do?sys_id=' + caseSysId;
        return 'now/' + (route == 'sow' ? 'sow' : 'cwf/agent') + '/record/x_2256809_connect_case/' + caseSysId;
    },

    /** The sys_ids of the group's active members. */
    members: function(groupSysId) {
        var ids = [];
        var member = new GlideRecord('sys_user_grmember');
        member.addQuery('group', groupSysId);
        member.addQuery('user.active', true);
        member.query();
        while (member.next())
            ids.push(member.getValue('user'));
        return ids;
    },

    /** Whether TSANet wrote it today, the same rule as copying notes to work notes. */
    _today: function(created) {
        if (!created)
            return false;
        var today = new GlideDateTime();
        today.setDisplayValue(new GlideDateTime().getLocalDate().getValue() + ' 00:00:00');
        return new GlideDateTime(created).compareTo(today) >= 0;
    },

    /**
     * Whether the note was written within ACTION_SECONDS of a partner action: the request, a partner answer
     * (stored before its notes), or the close. The request and the close are on the TSANet Case before its notes.
     */
    _actionNote: function(note, tsanetCase) {
        var times = [tsanetCase.getValue('request_date')];
        if (tsanetCase.getValue('status') == 'CLOSED')
            times.push(tsanetCase.getValue('tsanet_updated'));
        var answer = new GlideRecord('x_2256809_connect_response');
        answer.addQuery('tsanet_case', tsanetCase.getUniqueValue());
        answer.addQuery('type', 'IN', (this.PARTNER_RESPONSES[tsanetCase.getValue('direction')] || []).join(','));
        answer.query();
        while (answer.next())
            times.push(answer.getValue('tsanet_created'));
        var written = new GlideDateTime(note.getValue('tsanet_created')).getNumericValue();
        return times.some(function(time) {
            return !!time && Math.abs(written - new GlideDateTime(time).getNumericValue()) <= this.ACTION_SECONDS * 1000;
        }, this);
    },

    type: 'TSANetNotify'
};
