import { Record, UiAction } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'

// Accept and Reject on an inbound TSANet Case in the CSM/FSM Configurable Workspace. Each
// opens a dialog for what TSANet needs, then sends it through TSANetInbound (GlideAjax);
// the server checks everything again and stores TSANet's reply on the TSANet Case.
export const ANSWERABLE = "current.direction == 'INBOUND' && (current.status == 'OPEN' || current.status == 'INFORMATION')"

// Shared by both dialogs, placed inside onClick so each action's script is self-contained.
// Any failure shows on the form instead of failing silently.
const SEND = `function send(method, params, done) {
        try {
            var ga = new GlideAjax('x_2256809_connect.TSANetInbound');
            ga.addParam('sysparm_name', method);
            ga.addParam('sysparm_case_id', g_form.getUniqueValue());
            for (var name in params)
                ga.addParam(name, params[name]);
            ga.getXMLAnswer(function(answer) {
                // No answer means the call never got through (an expired session, say), not success.
                var result = { error: 'No answer from the server. Your answer may not have reached TSANet; reload the form to check its status.' };
                if (answer) {
                    try {
                        result = JSON.parse(answer);
                    } catch (e) {
                        result = { error: 'Unexpected answer from the server: ' + answer };
                    }
                }
                if (result.error) {
                    g_form.addErrorMessage(result.error);
                } else {
                    // The server changed the status and the link: show them, and hide Accept and Reject.
                    g_form.reload();
                    g_form.addInfoMessage(done);
                }
            });
        } catch (e) {
            g_form.addErrorMessage('Could not send the answer: ' + e.message);
        }
    }
    function value(result, name) {
        var fields = (result && result.updatedFields) || [];
        for (var i = 0; i < fields.length; i++)
            if (fields[i].name == name)
                return fields[i].value;
        return '';
    }`

const acceptAction = UiAction({
    $id: Now.ID['action_tsanet_accept'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_accept',
    name: 'Accept',
    hint: 'Accept this request from the partner, linked to one of our cases',
    roles: [userRole],
    condition: ANSWERABLE,
    showInsert: false,
    showUpdate: true,
    order: 100,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    ${SEND}
    // TSANet gets our case number, so a request with no case yet gets one here: a case the agent
    // picks, or a new one created from the request. The server says which table the cases are in.
    var ga = new GlideAjax('x_2256809_connect.TSANetInbound');
    ga.addParam('sysparm_name', 'ajaxAcceptForm');
    ga.addParam('sysparm_case_id', g_form.getUniqueValue());
    ga.getXMLAnswer(function(answer) {
        var form;
        try {
            // JSON.parse(null) is null, which counts as no answer below.
            form = JSON.parse(answer) || null;
        } catch (e) {
            form = null;
        }
        if (!form)
            form = { error: answer ? 'Unexpected answer from the server: ' + answer : 'No answer from the server. Reload the form and try again.' };
        if (form.error) {
            g_form.addErrorMessage(form.error);
            return;
        }
        var fields = [];
        if (!form.linked) {
            // An empty picker means a new case, created from this request: the dialog can't hide a field when
            // another changes, so there is no separate existing-or-new choice (#94).
            // A real field of the TSANet Case (host_record), so the workspace can look up the cases.
            fields.push({ type: 'reference', name: 'host_record', label: 'Existing ' + form.label + ' (leave empty for a new case)', reference: form.table,
                referringTable: 'x_2256809_connect_case', referringRecordId: g_form.getUniqueValue(),
                // The case the partner named in TSANet's form, when there is one; the agent can change it.
                value: form.suggested ? form.suggested.sysId : '', displayValue: form.suggested ? form.suggested.number : '' });
        }
        fields.push({ type: 'textarea', name: 'next_steps', label: 'Next steps', mandatory: true });
        g_modal.showFields({ title: 'Accept TSANet Case', fields: fields, size: 'md' }).then(function(result) {
            var host = value(result, 'host_record');
            send('ajaxAccept', {
                sysparm_host_choice: form.linked ? '' : host ? 'existing' : 'new',
                sysparm_host_id: host,
                sysparm_next_steps: value(result, 'next_steps')
            }, 'Accepted. TSANet has your answer.');
        });
    });
}`,
    },
})

const rejectAction = UiAction({
    $id: Now.ID['action_tsanet_reject'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_reject',
    name: 'Reject',
    hint: 'Decline this request; the reason goes back to the partner',
    roles: [userRole],
    condition: ANSWERABLE,
    showInsert: false,
    showUpdate: true,
    order: 110,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    ${SEND}
    g_modal.showFields({
        title: 'Reject TSANet Case',
        fields: [{ type: 'textarea', name: 'reason', label: 'Reason', mandatory: true }],
        size: 'md'
    }).then(function(result) {
        send('ajaxReject', { sysparm_reason: value(result, 'reason') }, 'Rejected. TSANet has your answer.');
    });
}`,
    },
})

// The workspace builds a record's action bar from form action layouts, and the TSANet Case
// table has none of its own (it isn't a task), so without these the buttons never show.
// The layout is ours, on the CSM/FSM workspace's action config, which is only referenced.
const CSM_WORKSPACE_ACTION_CONFIG = '46e658c35322101043d7ddeeff7b12b4'
const BUTTON = 0

const caseActionLayout = Record({
    $id: Now.ID['form_action_layout_tsanet_case'],
    table: 'sys_ux_form_action_layout',
    data: {
        name: 'TSANet Case Actions',
        table: 'x_2256809_connect_case',
        action_config: CSM_WORKSPACE_ACTION_CONFIG,
        specificity: 10,
        active: true,
    },
})

// For each action: a form action, its layout item, and the item's link into the layout.
const acceptFormAction = Record({
    $id: Now.ID['form_action_tsanet_accept'],
    table: 'sys_ux_form_action',
    data: { name: 'Accept', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: acceptAction, active: true },
})

const acceptItem = Record({
    $id: Now.ID['form_action_item_tsanet_accept'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Accept',
        label: 'Accept',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: acceptFormAction,
        overflow: false,
        color: 'primary',
        order: 100,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_accept'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: caseActionLayout,
        ux_form_action_layout_item: acceptItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'primary',
        order: 100,
        active: true,
    },
})

const rejectFormAction = Record({
    $id: Now.ID['form_action_tsanet_reject'],
    table: 'sys_ux_form_action',
    data: { name: 'Reject', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: rejectAction, active: true },
})

const rejectItem = Record({
    $id: Now.ID['form_action_item_tsanet_reject'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Reject',
        label: 'Reject',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: rejectFormAction,
        overflow: false,
        color: 'secondary',
        order: 110,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_reject'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: caseActionLayout,
        ux_form_action_layout_item: rejectItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'secondary',
        order: 110,
        active: true,
    },
})

// Create note: on a request TSANet takes notes on (accepted, or waiting for information), in either
// direction. Loads the default summary and TSANet's note types, asks for the note, and hands it to
// TSANetNotes, which stores it as Sending and sends it in the background (GlideAjax).
const createNoteAction = UiAction({
    $id: Now.ID['action_tsanet_create_note'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_create_note',
    name: 'Create note',
    hint: 'Send a note to the partner on this TSANet request',
    roles: [userRole],
    condition: "current.status == 'ACCEPTED' || current.status == 'INFORMATION'",
    showInsert: false,
    showUpdate: true,
    order: 120,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    function call(method, params, done) {
        try {
            var ga = new GlideAjax('x_2256809_connect.TSANetNotes');
            ga.addParam('sysparm_name', method);
            ga.addParam('sysparm_case_id', g_form.getUniqueValue());
            for (var name in params)
                ga.addParam(name, params[name]);
            ga.getXMLAnswer(function(answer) {
                var result = { error: 'No answer from the server. Reload the form to check whether the note was saved.' };
                if (answer) {
                    try {
                        result = JSON.parse(answer);
                    } catch (e) {
                        result = { error: 'Unexpected answer from the server: ' + answer };
                    }
                }
                if (result.error)
                    g_form.addErrorMessage(result.error);
                else
                    done(result);
            });
        } catch (e) {
            g_form.addErrorMessage('Could not create the note: ' + e.message);
        }
    }
    function value(result, name) {
        var fields = (result && result.updatedFields) || [];
        for (var i = 0; i < fields.length; i++)
            if (fields[i].name == name)
                return fields[i].value;
        return '';
    }
    call('ajaxNoteForm', {}, function(form) {
        var types = [{ displayValue: 'None', value: '' }];
        for (var i = 0; i < form.types.length; i++)
            types.push({ displayValue: form.types[i].label, value: form.types[i].value });
        if (form.warning)
            g_form.addInfoMessage(form.warning);
        g_modal.showFields({
            title: 'Create note',
            fields: [
                { type: 'string', name: 'summary', label: 'Summary', value: form.summary, mandatory: true },
                { type: 'textarea', name: 'description', label: 'Description', mandatory: true },
                { type: 'choice', name: 'priority', label: 'Priority', value: 'MEDIUM', mandatory: true, choices: [
                    { displayValue: 'Low', value: 'LOW' }, { displayValue: 'Medium', value: 'MEDIUM' }, { displayValue: 'High', value: 'HIGH' }] },
                { type: 'choice', name: 'type', label: 'Type', value: '', choices: types }
            ],
            size: 'md'
        }).then(function(result) {
            call('ajaxCreateNote', {
                sysparm_summary: value(result, 'summary'),
                sysparm_description: value(result, 'description'),
                sysparm_priority: value(result, 'priority'),
                sysparm_type: value(result, 'type')
            }, function() {
                g_form.reload();
                g_form.addInfoMessage('Sending your note to TSANet. It shows as Sent in the Notes list once TSANet has it.');
            });
        });
    });
}`,
    },
})

const createNoteFormAction = Record({
    $id: Now.ID['form_action_tsanet_create_note'],
    table: 'sys_ux_form_action',
    data: { name: 'Create note', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: createNoteAction, active: true },
})

const createNoteItem = Record({
    $id: Now.ID['form_action_item_tsanet_create_note'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Create note',
        label: 'Create note',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: createNoteFormAction,
        overflow: false,
        color: 'secondary',
        order: 120,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_create_note'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: caseActionLayout,
        ux_form_action_layout_item: createNoteItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'secondary',
        order: 120,
        active: true,
    },
})

// Change case: on a linked TSANet Case that TSANet takes updates on (TSANetCaseUpdates.updatable), in
// either direction. Picks another case with the same picker as Accept and hands it to TSANetChangeCase,
// which links it and sends the new case number to TSANet in the background (GlideAjax).
const changeCaseAction = UiAction({
    $id: Now.ID['action_tsanet_change_case'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_change_case',
    name: 'Change case',
    hint: 'Link this TSANet request to another of our cases and tell TSANet',
    roles: [userRole],
    // The platform keeps only 254 characters of a condition, so the status rule is called, not written out.
    condition: '!current.host_record.nil() && !current.token.nil() && new TSANetCaseUpdates().updatable(current)',
    showInsert: false,
    showUpdate: true,
    order: 130,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    function call(method, params, done) {
        try {
            var ga = new GlideAjax('x_2256809_connect.TSANetChangeCase');
            ga.addParam('sysparm_name', method);
            ga.addParam('sysparm_case_id', g_form.getUniqueValue());
            for (var name in params)
                ga.addParam(name, params[name]);
            ga.getXMLAnswer(function(answer) {
                var result = { error: 'No answer from the server. Reload the form to check which case is linked.' };
                if (answer) {
                    try {
                        result = JSON.parse(answer);
                    } catch (e) {
                        result = { error: 'Unexpected answer from the server: ' + answer };
                    }
                }
                if (result.error)
                    g_form.addErrorMessage(result.error);
                else
                    done(result);
            });
        } catch (e) {
            g_form.addErrorMessage('Could not change the case: ' + e.message);
        }
    }
    function value(result, name) {
        var fields = (result && result.updatedFields) || [];
        for (var i = 0; i < fields.length; i++)
            if (fields[i].name == name)
                return fields[i].value;
        return '';
    }
    call('ajaxChangeCaseForm', {}, function(form) {
        g_modal.showFields({
            title: 'Change case',
            fields: [
                // A real field of the TSANet Case (host_record), so the workspace can look up the cases.
                { type: 'reference', name: 'host_record', label: form.label, reference: form.table, mandatory: true,
                    referringTable: 'x_2256809_connect_case', referringRecordId: g_form.getUniqueValue(), value: '', displayValue: '' }
            ],
            size: 'md'
        }).then(function(result) {
            call('ajaxChangeCase', { sysparm_host_id: value(result, 'host_record') }, function(done) {
                g_form.reload();
                g_form.addInfoMessage('Linked to ' + done.number + '. Sending the new case number to TSANet.');
            });
        });
    });
}`,
    },
})

const changeCaseFormAction = Record({
    $id: Now.ID['form_action_tsanet_change_case'],
    table: 'sys_ux_form_action',
    data: { name: 'Change case', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: changeCaseAction, active: true },
})

const changeCaseItem = Record({
    $id: Now.ID['form_action_item_tsanet_change_case'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Change case',
        label: 'Change case',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: changeCaseFormAction,
        overflow: false,
        color: 'secondary',
        order: 130,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_change_case'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: caseActionLayout,
        ux_form_action_layout_item: changeCaseItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'secondary',
        order: 130,
        active: true,
    },
})

// The same buttons in the Service Operations Workspace (#50), for a TSANet Case opened there (for
// example from an incident's TSANet Request list). The workspace has its own action config, so the
// TSANet Case gets a second layout of ours on it, linking the same layout items: the actions, their
// conditions and scripts are shared. Where the workspace isn't installed the layout points at nothing.
const SOW_ACTION_CONFIG = 'f03cde97534130108b91ddeeff7b12f5'

const sowCaseActionLayout = Record({
    $id: Now.ID['form_action_layout_tsanet_case_sow'],
    table: 'sys_ux_form_action_layout',
    data: {
        name: 'TSANet Case Actions (Service Operations Workspace)',
        table: 'x_2256809_connect_case',
        action_config: SOW_ACTION_CONFIG,
        specificity: 10,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_accept_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: sowCaseActionLayout,
        ux_form_action_layout_item: acceptItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'primary',
        order: 100,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_reject_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: sowCaseActionLayout,
        ux_form_action_layout_item: rejectItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'secondary',
        order: 110,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_create_note_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: sowCaseActionLayout,
        ux_form_action_layout_item: createNoteItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'secondary',
        order: 120,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_change_case_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: {
        ux_form_action_layout: sowCaseActionLayout,
        ux_form_action_layout_item: changeCaseItem,
        table: 'x_2256809_connect_case',
        display_type: BUTTON,
        variant: 'secondary',
        order: 130,
        active: true,
    },
})

// Request information and Send information (#59): one text, sent through TSANetInformation (GlideAjax).
// If the input or TSANet's call was refused (the server's retry flag), the message shows on the form and
// the dialog opens again with the text kept. If TSANet has it or may have it (stored later, or no answer),
// only the message shows, so the step isn't sent twice. Shared by both actions, placed inside onClick.
const ASK = `function ask(title, label, method, done, text, error) {
        if (error) {
            g_form.clearMessages();
            g_form.addErrorMessage(error);
        }
        g_modal.showFields({
            title: title,
            fields: [{ type: 'textarea', name: 'text', label: label, mandatory: true, value: text || '' }],
            size: 'md'
        }).then(function(result) {
            var fields = (result && result.updatedFields) || [], typed = '';
            for (var i = 0; i < fields.length; i++)
                if (fields[i].name == 'text')
                    typed = fields[i].value;
            try {
                var ga = new GlideAjax('x_2256809_connect.TSANetInformation');
                ga.addParam('sysparm_name', method);
                ga.addParam('sysparm_case_id', g_form.getUniqueValue());
                ga.addParam('sysparm_text', typed);
                ga.getXMLAnswer(function(answer) {
                    var r = { error: 'No answer from the server. Reload the form to check whether it reached TSANet.' };
                    if (answer) {
                        try {
                            r = JSON.parse(answer);
                        } catch (e) {
                            r = { error: 'Unexpected answer from the server: ' + answer };
                        }
                    }
                    if (r.error && r.retry) {
                        ask(title, label, method, done, typed, r.error);
                    } else if (r.error) {
                        g_form.clearMessages();
                        g_form.addErrorMessage(r.error);
                    } else {
                        g_form.reload();
                        g_form.addInfoMessage(done);
                    }
                });
            } catch (e) {
                ask(title, label, method, done, typed, 'Could not send: ' + e.message);
            }
        });
    }`

const requestInfoAction = UiAction({
    $id: Now.ID['action_tsanet_request_information'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_request_information',
    name: 'Request information',
    hint: 'Ask the partner for more information before accepting',
    roles: [userRole],
    condition: "current.direction == 'INBOUND' && current.status == 'OPEN' && !current.token.nil()",
    showInsert: false,
    showUpdate: true,
    order: 140,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    ${ASK}
    ask('Request information', 'What information do you need?', 'ajaxRequestInformation',
        'Sent. TSANet has your request for information.', '', '');
}`,
    },
})

const sendInfoAction = UiAction({
    $id: Now.ID['action_tsanet_send_information'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_send_information',
    name: 'Send information',
    hint: 'Send the partner the information they asked for',
    roles: [userRole],
    condition: "current.direction == 'OUTBOUND' && current.status == 'INFORMATION' && !current.token.nil()",
    showInsert: false,
    showUpdate: true,
    order: 150,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    ${ASK}
    ask('Send information', 'Information for the partner', 'ajaxSendInformation',
        'Sent. TSANet has your information.', '', '');
}`,
    },
})

// Each action: a form action and a layout item, linked into the CSM and the SOW layouts.
const requestInfoItem = Record({
    $id: Now.ID['form_action_item_tsanet_request_information'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Request information',
        label: 'Request information',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: Record({
            $id: Now.ID['form_action_tsanet_request_information'],
            table: 'sys_ux_form_action',
            data: { name: 'Request information', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: requestInfoAction, active: true },
        }),
        overflow: false,
        color: 'secondary',
        order: 140,
        active: true,
    },
})

const sendInfoItem = Record({
    $id: Now.ID['form_action_item_tsanet_send_information'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Send information',
        label: 'Send information',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: Record({
            $id: Now.ID['form_action_tsanet_send_information'],
            table: 'sys_ux_form_action',
            data: { name: 'Send information', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: sendInfoAction, active: true },
        }),
        overflow: false,
        color: 'primary',
        order: 150,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_request_information'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: caseActionLayout, ux_form_action_layout_item: requestInfoItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 140, active: true },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_request_information_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: sowCaseActionLayout, ux_form_action_layout_item: requestInfoItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 140, active: true },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_send_information'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: caseActionLayout, ux_form_action_layout_item: sendInfoItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'primary', order: 150, active: true },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_send_information_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: sowCaseActionLayout, ux_form_action_layout_item: sendInfoItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'primary', order: 150, active: true },
})

// Close request (#59): on a request we submitted that the partner accepted (TSANet's guide: only the
// submitting side can close, after Accepted). A confirmation, then TSANetInformation.ajaxClose; the server
// checks direction and status again. Nothing to retype, so any error just shows on the form.
const closeRequestAction = UiAction({
    $id: Now.ID['action_tsanet_close_request'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_close_request',
    name: 'Close request',
    hint: 'Close this request at TSANet; the partner sees it closed',
    roles: [userRole],
    condition: "current.direction == 'OUTBOUND' && current.status == 'ACCEPTED' && !current.token.nil()",
    showInsert: false,
    showUpdate: true,
    order: 160,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    var number = g_form.getValue('number');
    g_modal.confirm('Close request', 'Close ' + number + ' at TSANet? The partner sees it closed, and it cannot be reopened from ServiceNow.', function(confirmed) {
        if (!confirmed)
            return;
        try {
            var ga = new GlideAjax('x_2256809_connect.TSANetInformation');
            ga.addParam('sysparm_name', 'ajaxClose');
            ga.addParam('sysparm_case_id', g_form.getUniqueValue());
            ga.getXMLAnswer(function(answer) {
                var r = { error: 'No answer from the server. Reload the form to check whether it reached TSANet.' };
                if (answer) {
                    try {
                        r = JSON.parse(answer);
                    } catch (e) {
                        r = { error: 'Unexpected answer from the server: ' + answer };
                    }
                }
                g_form.clearMessages();
                if (r.error) {
                    g_form.addErrorMessage(r.error);
                } else {
                    g_form.reload();
                    g_form.addInfoMessage('Closed. TSANet has closed ' + number + '.');
                }
            });
        } catch (e) {
            g_form.addErrorMessage('Could not close: ' + e.message);
        }
    });
}`,
    },
})

const closeRequestItem = Record({
    $id: Now.ID['form_action_item_tsanet_close_request'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Close request',
        label: 'Close request',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: Record({
            $id: Now.ID['form_action_tsanet_close_request'],
            table: 'sys_ux_form_action',
            data: { name: 'Close request', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: closeRequestAction, active: true },
        }),
        overflow: false,
        color: 'secondary',
        order: 160,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_close_request'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: caseActionLayout, ux_form_action_layout_item: closeRequestItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 160, active: true },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_close_request_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: sowCaseActionLayout, ux_form_action_layout_item: closeRequestItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 160, active: true },
})

// Send file to partner (#73): on a request TSANet takes updates on (the Create note rule), in either
// direction. Lists the files of the TSANet Case and its linked record (TSANetAttachments.ajaxFiles), asks
// which to send and a description, then sends them (ajaxSend) and shows one line per file. A refusal before
// anything reached TSANet (the retry flag) reopens the dialog with the choices kept. The classic right-click
// item (classic-send-files-action.now.ts) shares SENDABLE.
export const SENDABLE = "(current.status == 'ACCEPTED' || current.status == 'INFORMATION') && !current.token.nil()"

const sendFilesAction = UiAction({
    $id: Now.ID['action_tsanet_send_files'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_send_files',
    name: 'Send file to partner',
    hint: 'Send files attached here or to the linked case to the partner through TSANet',
    roles: [userRole],
    condition: SENDABLE,
    showInsert: false,
    showUpdate: true,
    order: 155,
    client: { isClient: true },
    workspace: {
        isConfigurableWorkspace: true,
        showFormButtonV2: true,
        clientScriptV2: `function onClick(g_form) {
    function call(method, params, done) {
        try {
            var ga = new GlideAjax('x_2256809_connect.TSANetAttachments');
            ga.addParam('sysparm_name', method);
            ga.addParam('sysparm_case_id', g_form.getUniqueValue());
            for (var name in params)
                ga.addParam(name, params[name]);
            ga.getXMLAnswer(function(answer) {
                var r = { error: 'No answer from the server. Reload the form to check whether the files reached TSANet.' };
                if (answer) {
                    try {
                        r = JSON.parse(answer);
                    } catch (e) {
                        r = { error: 'Unexpected answer from the server: ' + answer };
                    }
                }
                done(r);
            });
        } catch (e) {
            done({ error: 'Could not reach the server: ' + e.message, retry: true });
        }
    }
    function size(bytes) {
        return bytes < 1024 ? bytes + ' B' : bytes < 1048576 ? Math.round(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB';
    }
    function open(files, ticked, text, error) {
        if (error) {
            g_form.clearMessages();
            g_form.addErrorMessage(error);
        }
        var fields = [{ type: 'textarea', name: 'description', label: 'Description (up to 500 characters)', mandatory: true, value: text }];
        for (var i = 0; i < files.length; i++)
            fields.push({ type: 'boolean', name: 'file_' + i, value: !!ticked[files[i].id],
                label: files[i].name + ' (' + size(files[i].sizeBytes) + ', on ' + files[i].from + ')' });
        g_modal.showFields({ title: 'Send file to partner', fields: fields, size: 'md' }).then(function(result) {
            var values = {}, updated = (result && result.updatedFields) || [];
            for (var j = 0; j < updated.length; j++)
                values[updated[j].name] = updated[j].value;
            var typed = values.description || '', chosen = {}, ids = [];
            for (var k = 0; k < files.length; k++)
                if (values['file_' + k] === true || values['file_' + k] === 'true') {
                    chosen[files[k].id] = true;
                    ids.push(files[k].id);
                }
            if (!ids.length)
                return open(files, chosen, typed, 'Choose at least one file.');
            call('ajaxSend', { sysparm_attachment_ids: ids.join(','), sysparm_text: typed }, function(r) {
                if (r.error && r.retry)
                    return open(files, chosen, typed, r.error);
                g_form.clearMessages();
                if (r.error)
                    return g_form.addErrorMessage(r.error);
                for (var m = 0; m < r.results.length; m++) {
                    if (r.results[m].sent)
                        g_form.addInfoMessage('Sent to the partner: ' + r.results[m].fileName);
                    else
                        g_form.addErrorMessage('Not sent: ' + r.results[m].fileName + '. ' + r.results[m].message);
                }
            });
        });
    }
    call('ajaxFiles', {}, function(r) {
        if (r.error)
            return g_form.addErrorMessage(r.error);
        if (!r.files.length)
            return g_form.addInfoMessage('Attach the files to this TSANet Case or its linked case first (paperclip), then send.');
        open(r.files, {}, '', '');
    });
}`,
    },
})

const sendFilesItem = Record({
    $id: Now.ID['form_action_item_tsanet_send_files'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Send file to partner',
        label: 'Send file to partner',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: Record({
            $id: Now.ID['form_action_tsanet_send_files'],
            table: 'sys_ux_form_action',
            data: { name: 'Send file to partner', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: sendFilesAction, active: true },
        }),
        overflow: false,
        color: 'secondary',
        order: 155,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_send_files'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: caseActionLayout, ux_form_action_layout_item: sendFilesItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 155, active: true },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_send_files_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: sowCaseActionLayout, ux_form_action_layout_item: sendFilesItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 155, active: true },
})

// Refresh from TSANet (#101): on any TSANet Case with a request, whatever its status. Fetches the request now
// and stores it as a webhook delivery does (TSANetSync.refresh). A server-side action, so no dialog and no
// GlideAjax; the classic right-click item (classic-answer-actions.now.ts) runs the same script.
export const REFRESHABLE = '!current.token.nil()'
export const REFRESH_SCRIPT = `try {
    var stored = new TSANetSync().refresh(current);
    gs.addInfoMessage(stored.updated ? 'Updated from TSANet.' : 'No change: this TSANet Case already matches TSANet.');
} catch (e) {
    gs.addErrorMessage('Could not refresh from TSANet: ' + String(e.message).replace(/^TSANet: /, ''));
}
action.setRedirectURL(current);`

const refreshAction = UiAction({
    $id: Now.ID['action_tsanet_refresh'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_refresh',
    name: 'Refresh from TSANet',
    hint: 'Fetch this request from TSANet now, instead of waiting for the next sync',
    roles: [userRole],
    condition: REFRESHABLE,
    showInsert: false,
    showUpdate: true,
    order: 170,
    workspace: { isConfigurableWorkspace: true, showFormButtonV2: true },
    script: REFRESH_SCRIPT,
})

const refreshItem = Record({
    $id: Now.ID['form_action_item_tsanet_refresh'],
    table: 'sys_ux_form_action_layout_item',
    data: {
        name: 'Refresh from TSANet',
        label: 'Refresh from TSANet',
        table: 'x_2256809_connect_case',
        item_type: 'action',
        action: Record({
            $id: Now.ID['form_action_tsanet_refresh'],
            table: 'sys_ux_form_action',
            data: { name: 'Refresh from TSANet', table: 'x_2256809_connect_case', action_type: 'ui_action', ui_action: refreshAction, active: true },
        }),
        overflow: false,
        color: 'secondary',
        order: 170,
        active: true,
    },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_refresh'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: caseActionLayout, ux_form_action_layout_item: refreshItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 170, active: true },
})

Record({
    $id: Now.ID['form_action_item_link_tsanet_refresh_sow'],
    table: 'sys_ux_m2m_action_layout_item',
    data: { ux_form_action_layout: sowCaseActionLayout, ux_form_action_layout_item: refreshItem, table: 'x_2256809_connect_case', display_type: BUTTON, variant: 'secondary', order: 170, active: true },
})
