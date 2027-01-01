import { Acl, UiAction, UiPage } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'
import { ANSWERABLE, REFRESHABLE, REFRESH_SCRIPT } from './tsanet-case-actions.now'

// Accept and Reject on an inbound TSANet Case in the classic UI (#65): items in the classic form's
// right-click menu, with classic dialogs in front of the same TSANetInbound methods the workspace
// buttons call (the server checks everything again). They are separate from the workspace actions
// (tsanet-case-actions.now.ts) because the classic UI doesn't show an action that also carries
// workspace settings (#66). Each pair shares userRole and the ANSWERABLE condition.

UiAction({
    $id: Now.ID['action_classic_accept'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_classic_accept',
    name: 'Accept',
    hint: 'Accept this request from the partner, linked to one of our cases',
    roles: [userRole],
    condition: ANSWERABLE,
    showInsert: false,
    showUpdate: true,
    order: 100,
    form: { showContextMenu: true },
    client: { isClient: true, onClick: 'x2256809ClassicAccept()' },
    script: `function x2256809ClassicAccept() {
    var dialog = new GlideModal('x_2256809_connect_accept_dialog', false, 'modal-md');
    dialog.setTitle('Accept TSANet Case');
    dialog.render();
}`,
})

UiAction({
    $id: Now.ID['action_classic_reject'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_classic_reject',
    name: 'Reject',
    hint: 'Decline this request; the reason goes back to the partner',
    roles: [userRole],
    condition: ANSWERABLE,
    showInsert: false,
    showUpdate: true,
    order: 110,
    form: { showContextMenu: true },
    client: { isClient: true, onClick: 'x2256809ClassicReject()' },
    script: `function x2256809ClassicReject() {
    var dialog = new GlideModal('x_2256809_connect_reject_dialog', false, 'modal-md');
    dialog.setTitle('Reject TSANet Case');
    dialog.render();
}`,
})

// Refresh from TSANet (#101) in the classic right-click menu: the workspace action's role, condition and
// server script, with no dialog.
UiAction({
    $id: Now.ID['action_classic_refresh'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_classic_refresh',
    name: 'Refresh from TSANet',
    hint: 'Fetch this request from TSANet now, instead of waiting for the next sync',
    roles: [userRole],
    condition: REFRESHABLE,
    showInsert: false,
    showUpdate: true,
    order: 170,
    form: { showContextMenu: true },
    script: REFRESH_SCRIPT,
})

// The classic Reject dialog (#77): a UI page like the Accept dialog's, because the instance sanitizes HTML
// handed to GlideModal.renderWithContent and its buttons' handlers didn't run. It opens on top of the
// TSANet Case form, so it reads the record from g_form.
UiPage({
    $id: Now.ID['page_classic_reject_dialog'],
    endpoint: 'x_2256809_connect_reject_dialog.do',
    description: 'Classic Reject dialog for an inbound TSANet Case (#77).',
    html: `<?xml version="1.0" encoding="utf-8" ?>
<j:jelly trim="false" xmlns:j="jelly:core" xmlns:g="glide" xmlns:j2="null" xmlns:g2="null">
    <label for="x2256809_reason">Reason</label>
    <textarea id="x2256809_reason" class="form-control" rows="4"></textarea>
    <div id="x2256809_reject_error" class="text-danger" style="margin-top:8px"></div>
    <div style="text-align:right;margin-top:12px">
        <button type="button" class="btn btn-default" onclick="GlideModal.get().destroy()">Cancel</button>
        <button type="button" id="x2256809_reject_ok" class="btn btn-primary" onclick="x2256809RejectOk()">OK</button>
    </div>
</j:jelly>`,
    clientScript: `function x2256809RejectOk() {
    var reason = (gel('x2256809_reason').value || '').trim();
    var error = gel('x2256809_reject_error');
    if (!reason) {
        error.innerText = 'Fill in: Reason';
        return;
    }
    gel('x2256809_reject_ok').disabled = true;
    var ga = new GlideAjax('x_2256809_connect.TSANetInbound');
    ga.addParam('sysparm_name', 'ajaxReject');
    ga.addParam('sysparm_case_id', g_form.getUniqueValue());
    ga.addParam('sysparm_reason', reason);
    ga.getXMLAnswer(function(answer) {
        var result;
        try {
            // JSON.parse(null) is null, which counts as no answer below.
            result = JSON.parse(answer) || null;
        } catch (e) {
            result = null;
        }
        // No answer means the call never got through, not success.
        if (!result)
            result = { error: answer ? 'Unexpected answer from the server: ' + answer : 'No answer from the server. Your answer may not have reached TSANet; reload the form to check its status.' };
        GlideModal.get().destroy();
        // A server error closes the dialog, as in the workspace: TSANet may already have the answer
        // (stored later by the sync), so the dialog never offers a second send.
        if (result.error) {
            g_form.addErrorMessage(result.error);
            return;
        }
        location.reload();
    });
}`,
})

// The Reject dialog page is for the same users as the right-click item that opens it, like Accept's.
Acl({
    $id: Now.ID['acl_page_reject_dialog_read'],
    type: 'ui_page',
    name: 'x_2256809_connect_reject_dialog',
    operation: 'read',
    roles: [userRole],
})

// The classic Accept dialog: the case picker (filled in with the case the partner named, #62; empty
// means a new case, as in the workspace dialog, #94), and Next steps. A request that is already linked only asks for Next steps.
// What to show comes from TSANetInbound.ajaxAcceptForm, the same call as the workspace dialog's. The
// dialog opens on top of the TSANet Case form, so it reads the record's sys_id from that form.
UiPage({
    $id: Now.ID['page_classic_accept_dialog'],
    endpoint: 'x_2256809_connect_accept_dialog.do',
    description: 'Classic Accept dialog for an inbound TSANet Case (#65).',
    html: `<?xml version="1.0" encoding="utf-8" ?>
<j:jelly trim="false" xmlns:j="jelly:core" xmlns:g="glide" xmlns:j2="null" xmlns:g2="null">
    <g:evaluate var="jvar_qualifier" expression="new TSANetHostRecords().qualifier()" />
    <div id="x2256809_host_part" style="display:none">
        <label id="x2256809_host_label">Existing case (leave empty for a new case)</label>
        <g:ui_reference name="x2256809_host_record" id="x2256809_host_record" table="task" query="\${HTML:jvar_qualifier}" />
    </div>
    <label for="x2256809_next_steps" style="margin-top:8px"><span class="text-danger" aria-hidden="true">* </span>Next steps</label>
    <textarea id="x2256809_next_steps" class="form-control" rows="4" aria-required="true"></textarea>
    <div id="x2256809_accept_error" class="text-danger" style="margin-top:8px"></div>
    <div style="text-align:right;margin-top:12px">
        <button type="button" class="btn btn-default" onclick="GlideModal.get().destroy()">Cancel</button>
        <button type="button" id="x2256809_accept_ok" class="btn btn-primary" onclick="x2256809AcceptOk()" disabled="disabled">OK</button>
    </div>
</j:jelly>`,
    clientScript: `var x2256809Linked = false;

function x2256809AcceptParse(answer, noAnswer) {
    var result;
    try {
        // JSON.parse(null) is null, which counts as no answer below.
        result = JSON.parse(answer) || null;
    } catch (e) {
        result = null;
    }
    // No answer means the call never got through, not success.
    return result || { error: answer ? 'Unexpected answer from the server: ' + answer : 'No answer from the server. ' + noAnswer };
}

(function() {
    var ga = new GlideAjax('x_2256809_connect.TSANetInbound');
    ga.addParam('sysparm_name', 'ajaxAcceptForm');
    ga.addParam('sysparm_case_id', g_form.getUniqueValue());
    ga.getXMLAnswer(function(answer) {
        var form = x2256809AcceptParse(answer, 'Close this dialog, reload the form and try again.');
        if (form.error) {
            gel('x2256809_accept_error').innerText = form.error;
            return;
        }
        x2256809Linked = !!form.linked;
        if (!x2256809Linked) {
            gel('x2256809_host_part').style.display = '';
            gel('x2256809_host_label').innerText = 'Existing ' + form.label + ' (leave empty for a new case)';
            if (form.suggested) {
                gel('x2256809_host_record').value = form.suggested.sysId;
                gel('sys_display.x2256809_host_record').value = form.suggested.number;
            }
        }
        gel('x2256809_accept_ok').disabled = false;
    });
})();

function x2256809AcceptOk() {
    var error = gel('x2256809_accept_error');
    var nextSteps = (gel('x2256809_next_steps').value || '').trim();
    var host = x2256809Linked ? '' : gel('x2256809_host_record').value;
    var choice = x2256809Linked ? '' : host ? 'existing' : 'new';
    if (!nextSteps) {
        error.innerText = 'Fill in: Next steps';
        return;
    }
    gel('x2256809_accept_ok').disabled = true;
    var ga = new GlideAjax('x_2256809_connect.TSANetInbound');
    ga.addParam('sysparm_name', 'ajaxAccept');
    ga.addParam('sysparm_case_id', g_form.getUniqueValue());
    ga.addParam('sysparm_host_choice', choice);
    ga.addParam('sysparm_host_id', host);
    ga.addParam('sysparm_next_steps', nextSteps);
    ga.getXMLAnswer(function(answer) {
        var result = x2256809AcceptParse(answer, 'Your answer may not have reached TSANet; reload the form to check its status.');
        GlideModal.get().destroy();
        // A server error closes the dialog, as in the workspace: TSANet may already have the answer
        // (stored later by the sync), so the dialog never offers a second send.
        if (result.error) {
            g_form.addErrorMessage(result.error);
            return;
        }
        location.reload();
    });
}`,
})

// The Accept dialog page is for the same users as the right-click items that open it, also when its
// URL is opened directly, like the Create TSANet Case page (acls/create-case-page.now.ts).
Acl({
    $id: Now.ID['acl_page_accept_dialog_read'],
    type: 'ui_page',
    name: 'x_2256809_connect_accept_dialog',
    operation: 'read',
    roles: [userRole],
})
