import { Acl } from '@servicenow/sdk/core'
import { adminRole, userRole } from '../roles.now'

// The log is written only by the app, as the system: nobody creates or changes entries by hand, so create
// and write refuse everyone, the System Administrator too (no admin override), and the New and Save buttons
// don't show. Without a rule the platform would let the admin through. Users read, so agents see a TSANet
// Case's transactions; admins may delete a wrong entry. The Request and Response fields carry personal data
// (contacts, partner form answers): admins only.

Acl({
    $id: Now.ID['acl_log_create_none'],
    type: 'record',
    table: 'x_2256809_connect_log',
    operation: 'create',
    adminOverrides: false,
    script: 'answer = false;',
})

Acl({
    $id: Now.ID['acl_log_write_none'],
    type: 'record',
    table: 'x_2256809_connect_log',
    operation: 'write',
    adminOverrides: false,
    script: 'answer = false;',
})

Acl({
    $id: Now.ID['acl_log_read'],
    type: 'record',
    table: 'x_2256809_connect_log',
    operation: 'read',
    roles: [userRole],
})

Acl({
    $id: Now.ID['acl_log_delete'],
    type: 'record',
    table: 'x_2256809_connect_log',
    operation: 'delete',
    roles: [adminRole],
})

Acl({
    $id: Now.ID['acl_log_read_request_body'],
    type: 'record',
    table: 'x_2256809_connect_log',
    field: 'request_body',
    operation: 'read',
    roles: [adminRole],
})

Acl({
    $id: Now.ID['acl_log_read_response_body'],
    type: 'record',
    table: 'x_2256809_connect_log',
    field: 'response_body',
    operation: 'read',
    roles: [adminRole],
})
