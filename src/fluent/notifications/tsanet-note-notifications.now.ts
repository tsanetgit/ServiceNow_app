import { EmailNotification, Record } from '@servicenow/sdk/core'
import { noteInboundEvent } from '../events/tsanet-note-inbound-event.now'

// A partner note: an email and a bell message to the owner of the linked case or incident, or the group
// (TSANetNotify.recipients). The same shape as the new-request notifications; an admin can switch off either.

// The link in the email, to the note's TSANet Case. TSANetNotify fills in its open_path just before notifying.
Record({
    $id: Now.ID['mail_script_note_link'],
    table: 'sys_script_email',
    data: {
        name: 'x_2256809_connect_note_link',
        new_lines_to_html: false,
        script: `(function runMailScript(current, template, email, email_action, event) {
    var tsanetCase = current.tsanet_case.getRefRecord();
    template.print('<a href="' + gs.getProperty('glide.servlet.uri') + tsanetCase.getValue('open_path') + '">Open ' + tsanetCase.getValue('number') + '</a>');
})(current, template, email, email_action, event);`,
    },
})

EmailNotification({
    $id: Now.ID['email_note_inbound'],
    table: 'x_2256809_connect_note',
    name: 'TSANet - partner note (email)',
    description: 'Tells the owner of the linked case or incident, or the TSANet group, about a note from the partner.',
    active: true,
    triggerConditions: {
        generationType: 'event',
        eventName: 'x_2256809_connect.note.inbound',
    },
    recipientDetails: {
        eventParm1WithRecipient: true,
        // Without it, an admin who runs the sync by hand gets no email about what it brings in.
        sendToCreator: true,
    },
    emailContent: {
        contentType: 'text/html',
        subject: 'TSANet note on \${tsanet_case.number} from \${tsanet_case.partner}',
        messageHtml: `<p>\${tsanet_case.partner} added a note to TSANet request \${tsanet_case.number}.</p>
<p>Summary: \${summary}<br>Priority: \${priority}</p>
<p>\${mail_script:x_2256809_connect_note_link}</p>`,
    },
})

const bell = Record({
    $id: Now.ID['bell_note_inbound'],
    table: 'sys_notification',
    data: {
        name: 'TSANet - partner note (bell)',
        active: true,
        table: 'x_2256809_connect_note',
        triggered_by: 'event',
        event: noteInboundEvent,
        // The users: ServiceNow doesn't deliver a bell message to a group.
        event_parm_1: false,
        event_parm_2: true,
        event_parm_2_table: 'sys_user',
        include_originator: true,
        order: 100,
    },
})

Record({
    $id: Now.ID['bell_note_inbound_content'],
    table: 'sys_notification_next_experience_content',
    data: {
        name: 'TSANet - partner note',
        notification: bell,
        active: true,
        // ServiceNow's own "Next Experience Route", the same record on every instance.
        route: 'bccd1214533201107cd3ddeeff7b1289',
        message_heading: 'TSANet note on \${tsanet_case.number} from \${tsanet_case.partner}',
        // A click opens the TSANet Case's open_path. Bell messages take field values only, not mail scripts.
        use_action: true,
        action_name: 'NAV_ITEM_SELECTED',
        action_payload: '{"route":"classic","params":{"target":"\${tsanet_case.open_path}"}}',
        message: '\${summary}',
    },
})
