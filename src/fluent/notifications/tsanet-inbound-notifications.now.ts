import { EmailNotification, Record } from '@servicenow/sdk/core'
import { inboundEvent } from '../events/tsanet-inbound-event.now'

// A new inbound request: an email and a bell message to the group in x_2256809_connect.notify.inbound_group.
// Two records, because ServiceNow keeps email and bell notifications apart; an admin can switch off either.

// The link in the email. Where it opens is in open_path, which TSANetSync fills in from x_2256809_connect.notify.open_in.
Record({
    $id: Now.ID['mail_script_case_link'],
    table: 'sys_script_email',
    data: {
        name: 'x_2256809_connect_case_link',
        new_lines_to_html: false,
        script: `(function runMailScript(current, template, email, email_action, event) {
    template.print('<a href="' + gs.getProperty('glide.servlet.uri') + current.getValue('open_path') + '">Open ' + current.getValue('number') + '</a>');
})(current, template, email, email_action, event);`,
    },
})

EmailNotification({
    $id: Now.ID['email_case_inbound'],
    table: 'x_2256809_connect_case',
    name: 'TSANet - new inbound request (email)',
    description: 'Tells the group chosen on the TSANet Connect setup page about a new request from a partner.',
    active: true,
    triggerConditions: {
        generationType: 'event',
        eventName: 'x_2256809_connect.case.inbound',
    },
    recipientDetails: {
        eventParm1WithRecipient: true,
        // Without it, an admin who runs the sync by hand gets no email about what it brings in.
        sendToCreator: true,
    },
    emailContent: {
        contentType: 'text/html',
        subject: 'New TSANet request \${number} from \${partner}',
        messageHtml: `<p>\${partner} sent a new TSANet request.</p>
<p>Request: \${number}<br>Priority: \${priority}<br>Summary: \${summary}<br>Respond by: \${response_sla}</p>
<p>\${mail_script:x_2256809_connect_case_link}</p>`,
    },
})

const bell = Record({
    $id: Now.ID['bell_case_inbound'],
    table: 'sys_notification',
    data: {
        name: 'TSANet - new inbound request (bell)',
        active: true,
        table: 'x_2256809_connect_case',
        triggered_by: 'event',
        event: inboundEvent,
        // The group's members: ServiceNow doesn't deliver a bell message to a group.
        event_parm_1: false,
        event_parm_2: true,
        event_parm_2_table: 'sys_user',
        include_originator: true,
        order: 100,
    },
})

Record({
    $id: Now.ID['bell_case_inbound_content'],
    table: 'sys_notification_next_experience_content',
    data: {
        name: 'TSANet - new inbound request',
        notification: bell,
        active: true,
        // ServiceNow's own "Next Experience Route", the same record on every instance.
        route: 'bccd1214533201107cd3ddeeff7b1289',
        message_heading: 'New TSANet request \${number} from \${partner}',
        // A click opens open_path. Bell messages take field values only, not mail scripts.
        use_action: true,
        action_name: 'NAV_ITEM_SELECTED',
        action_payload: '{"route":"classic","params":{"target":"\${open_path}"}}',
        message: 'Priority: \${priority} • Respond by: \${response_sla} • \${summary}',
    },
})
