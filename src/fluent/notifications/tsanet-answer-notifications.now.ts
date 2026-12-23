import { EmailNotification, Record } from '@servicenow/sdk/core'
import { caseClosedEvent, responseInboundEvent } from '../events/tsanet-partner-answer-events.now'

// The partner's answers and closes: an email and a bell message each, to the owner of the linked case or
// incident, or the group (TSANetNotify.recipients). The same shape as the note notifications; an admin can
// switch off any of them. The email links come from the mail scripts of the note and new-request notifications.

EmailNotification({
    $id: Now.ID['email_response_inbound'],
    table: 'x_2256809_connect_response',
    name: 'TSANet - partner answer (email)',
    description: 'Tells the owner of the linked case or incident, or the TSANet group, about an answer from the partner.',
    active: true,
    triggerConditions: {
        generationType: 'event',
        eventName: 'x_2256809_connect.response.inbound',
    },
    recipientDetails: {
        eventParm1WithRecipient: true,
        // Without it, an admin who runs the sync by hand gets no email about what it brings in.
        sendToCreator: true,
    },
    emailContent: {
        contentType: 'text/html',
        subject: 'TSANet answer on \${tsanet_case.number} from \${tsanet_case.partner}: \${type}',
        messageHtml: `<p>\${tsanet_case.partner} answered TSANet request \${tsanet_case.number}: \${type}.</p>
<p>Engineer: \${engineer_name} \${engineer_email} \${engineer_phone}<br>Their case: \${case_number}</p>
<p>Next steps: \${next_steps}</p>
<p>\${mail_script:x_2256809_connect_note_link}</p>`,
    },
})

const responseBell = Record({
    $id: Now.ID['bell_response_inbound'],
    table: 'sys_notification',
    data: {
        name: 'TSANet - partner answer (bell)',
        active: true,
        table: 'x_2256809_connect_response',
        triggered_by: 'event',
        event: responseInboundEvent,
        // The users: ServiceNow doesn't deliver a bell message to a group.
        event_parm_1: false,
        event_parm_2: true,
        event_parm_2_table: 'sys_user',
        include_originator: true,
        order: 100,
    },
})

Record({
    $id: Now.ID['bell_response_inbound_content'],
    table: 'sys_notification_next_experience_content',
    data: {
        name: 'TSANet - partner answer',
        notification: responseBell,
        active: true,
        // ServiceNow's own "Next Experience Route", the same record on every instance.
        route: 'bccd1214533201107cd3ddeeff7b1289',
        message_heading: 'TSANet answer on \${tsanet_case.number} from \${tsanet_case.partner}',
        // A click opens the TSANet Case's open_path. Bell messages take field values only, not mail scripts.
        use_action: true,
        action_name: 'NAV_ITEM_SELECTED',
        action_payload: '{"route":"classic","params":{"target":"\${tsanet_case.open_path}"}}',
        message: '\${type} • \${engineer_name}',
    },
})

EmailNotification({
    $id: Now.ID['email_case_closed'],
    table: 'x_2256809_connect_case',
    name: 'TSANet - partner closed (email)',
    description: 'Tells the owner of the linked case or incident, or the TSANet group, that a request the partner sent was closed.',
    active: true,
    triggerConditions: {
        generationType: 'event',
        eventName: 'x_2256809_connect.case.closed',
    },
    recipientDetails: {
        eventParm1WithRecipient: true,
        sendToCreator: true,
    },
    emailContent: {
        contentType: 'text/html',
        subject: 'TSANet request \${number} from \${partner} was closed',
        messageHtml: `<p>TSANet request \${number} from \${partner} was closed.</p>
<p>Summary: \${summary}</p>
<p>\${mail_script:x_2256809_connect_case_link}</p>`,
    },
})

const closedBell = Record({
    $id: Now.ID['bell_case_closed'],
    table: 'sys_notification',
    data: {
        name: 'TSANet - partner closed (bell)',
        active: true,
        table: 'x_2256809_connect_case',
        triggered_by: 'event',
        event: caseClosedEvent,
        event_parm_1: false,
        event_parm_2: true,
        event_parm_2_table: 'sys_user',
        include_originator: true,
        order: 100,
    },
})

Record({
    $id: Now.ID['bell_case_closed_content'],
    table: 'sys_notification_next_experience_content',
    data: {
        name: 'TSANet - partner closed',
        notification: closedBell,
        active: true,
        route: 'bccd1214533201107cd3ddeeff7b1289',
        message_heading: 'TSANet request \${number} from \${partner} was closed',
        use_action: true,
        action_name: 'NAV_ITEM_SELECTED',
        action_payload: '{"route":"classic","params":{"target":"\${open_path}"}}',
        message: '\${summary}',
    },
})
