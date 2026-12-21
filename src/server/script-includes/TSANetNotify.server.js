/**
 * TSANetNotify - who is told about TSANet activity, and where the message opens (#81).
 *
 * It only queues events; ServiceNow's own notifications listen to them, so an admin can change or switch
 * them off. TSANetSync uses it for new inbound requests, the "partner note" business rule for partner notes.
 */
var TSANetNotify = Class.create();
TSANetNotify.prototype = {
    SCOPE: 'x_2256809_connect',
    // Registered in tsanet-note-inbound-event.now.ts.
    NOTE_EVENT: 'x_2256809_connect.note.inbound',
    // A note written this soon after the request is the partner's "Case created." note, part of creating the
    // request, which the new-request notification already covers.
    CREATION_SECONDS: 60,

    /**
     * Tells the owner of the linked case or incident about a note the partner added, unless TSANet wrote it
     * before today (an old note brought in by a sync) or with the request itself, or before the first sync has
     * finished (the first sync notifies nobody). Never throws: the note is stored, and a notification must not
     * make that fail.
     */
    partnerNote: function(note) {
        try {
            if (note.getValue('direction') != 'INBOUND' || !this._today(note.getValue('tsanet_created')))
                return;
            if (!gs.getProperty(this.SCOPE + '.sync.last_success', ''))
                return;
            var tsanetCase = new GlideRecord('x_2256809_connect_case');
            if (!tsanetCase.get(note.getValue('tsanet_case')) || this._creationNote(note, tsanetCase))
                return;
            var to = this.recipients(tsanetCase);
            if (!to)
                return;
            tsanetCase.setValue('open_path', this.openPath(tsanetCase.getUniqueValue()));
            tsanetCase.update();
            this.queue(this.NOTE_EVENT, note, to);
        } catch (e) {
            gs.error('[TSANet] Could not notify about a partner note: ' + e.message);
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

    _creationNote: function(note, tsanetCase) {
        var requested = tsanetCase.getValue('request_date');
        if (!requested)
            return false;
        var gap = new GlideDateTime(note.getValue('tsanet_created')).getNumericValue() - new GlideDateTime(requested).getNumericValue();
        return Math.abs(gap) <= this.CREATION_SECONDS * 1000;
    },

    type: 'TSANetNotify'
};
