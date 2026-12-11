import { Acl, ScriptInclude } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'

ScriptInclude({
    $id: Now.ID['tsanet_attachments'],
    name: 'TSANetAttachments',
    apiName: 'x_2256809_connect.TSANetAttachments',
    active: true,
    // Called from the workspace through GlideAjax, like TSANetInformation: the execute ACL below
    // limits it to the app's user role.
    accessibleFrom: 'public',
    clientCallable: true,
    description: 'Send files from a TSANet Case to the partner through TSANet, called through GlideAjax.',
    script: Now.include('../../server/script-includes/TSANetAttachments.server.js'),
})

// The same users as the other TSANet Case actions.
Acl({
    $id: Now.ID['acl_tsanet_attachments_execute'],
    type: 'client_callable_script_include',
    name: 'x_2256809_connect.TSANetAttachments',
    operation: 'execute',
    roles: [userRole],
})
