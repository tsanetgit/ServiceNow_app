import { Record } from '@servicenow/sdk/core'

// Queued by TSANetNotify for each new note from the partner, on the note.
// parm1 is the owner or the group (for the email), parm2 the users (for the bell message); the notifications
// in tsanet-note-notifications.now.ts listen to it.
export const noteInboundEvent = Record({
    $id: Now.ID['event_note_inbound'],
    table: 'sysevent_register',
    data: {
        suffix: 'note.inbound',
        event_name: 'x_2256809_connect.note.inbound',
        table: 'x_2256809_connect_note',
        description: 'A TSANet partner added a note to a request',
        fired_by: 'TSANetNotify.partnerNote',
    },
})
