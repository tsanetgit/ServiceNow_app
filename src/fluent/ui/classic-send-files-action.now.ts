import { Acl, UiAction, UiPage } from '@servicenow/sdk/core'
import { userRole } from '../roles.now'
import { SENDABLE } from './tsanet-case-actions.now'

// Send file to partner in the classic UI's right-click menu (#73): the same TSANetAttachments calls,
// messages and retry rule as the workspace button (tsanet-case-actions.now.ts). A separate record, because
// the classic UI doesn't show an action that also carries workspace settings (#66). The dialog is a UI page,
// like classic Accept's (classic-answer-actions.now.ts): its buttons work there, while the instance
// sanitizes HTML handed to GlideModal.renderWithContent. File names come from users, so they are added to
// the dialog as text, and escaped in the form messages (classic messages render HTML).
UiAction({
    $id: Now.ID['action_classic_send_files'],
    table: 'x_2256809_connect_case',
    actionName: 'x_2256809_connect_classic_send_files',
    name: 'Send file to partner',
    hint: 'Send files attached here or to the linked case to the partner through TSANet',
    roles: [userRole],
    condition: SENDABLE,
    showInsert: false,
    showUpdate: true,
    order: 155,
    form: { showContextMenu: true },
    client: { isClient: true, onClick: 'x2256809ClassicSendFiles()' },
    // With no files to send, a message instead of an empty dialog; the dialog lists them again itself.
    script: `function x2256809ClassicSendFiles() {
    var ga = new GlideAjax('x_2256809_connect.TSANetAttachments');
    ga.addParam('sysparm_name', 'ajaxFiles');
    ga.addParam('sysparm_case_id', g_form.getUniqueValue());
    ga.getXMLAnswer(function(answer) {
        var r;
        try {
            r = JSON.parse(answer);
        } catch (e) {
            r = { files: [1] };
        }
        // No answer at all (JSON.parse(null) is null) also goes to the dialog, which says so.
        if (r && r.files && !r.files.length)
            return g_form.addInfoMessage('Attach the files to this TSANet Case or its linked case first (paperclip), then send.');
        // Anything else, errors included, goes to the dialog, which shows them.
        var dialog = new GlideModal('x_2256809_connect_send_files_dialog', false, 'modal-md');
        dialog.setTitle('Send file to partner');
        dialog.render();
    });
}`,
})

// The dialog: the files of the TSANet Case and its linked record (TSANetAttachments.ajaxFiles), a tick box
// for each, and a description. It opens on top of the TSANet Case form, so it reads the record from g_form.
UiPage({
    $id: Now.ID['page_classic_send_files_dialog'],
    endpoint: 'x_2256809_connect_send_files_dialog.do',
    description: 'Classic Send file to partner dialog for a TSANet Case (#73).',
    html: `<?xml version="1.0" encoding="utf-8" ?>
<j:jelly trim="false" xmlns:j="jelly:core" xmlns:g="glide" xmlns:j2="null" xmlns:g2="null">
    <label>Files</label>
    <div id="x2256809_send_files">Loading...</div>
    <label for="x2256809_send_text" style="margin-top:8px">Description (up to 500 characters)</label>
    <textarea id="x2256809_send_text" class="form-control" rows="4"></textarea>
    <div id="x2256809_send_error" class="text-danger" style="margin-top:8px"></div>
    <div style="text-align:right;margin-top:12px">
        <button type="button" class="btn btn-default" onclick="GlideModal.get().destroy()">Cancel</button>
        <button type="button" id="x2256809_send_ok" class="btn btn-primary" onclick="x2256809SendFilesOk()" disabled="disabled">OK</button>
    </div>
</j:jelly>`,
    clientScript: `var x2256809Files = [];

function x2256809Esc(text) {
    return String(text == null ? '' : text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function x2256809FilesCall(method, params, done) {
    var ga = new GlideAjax('x_2256809_connect.TSANetAttachments');
    ga.addParam('sysparm_name', method);
    ga.addParam('sysparm_case_id', g_form.getUniqueValue());
    for (var name in params)
        ga.addParam(name, params[name]);
    ga.getXMLAnswer(function(answer) {
        // No answer means the call never got through, not success.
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
}

(function() {
    x2256809FilesCall('ajaxFiles', {}, function(r) {
        var box = gel('x2256809_send_files');
        box.innerText = '';
        if (r.error || !r.files.length) {
            GlideModal.get().destroy();
            if (r.error)
                g_form.addErrorMessage(x2256809Esc(r.error));
            else
                g_form.addInfoMessage('Attach the files to this TSANet Case or its linked case first (paperclip), then send.');
            return;
        }
        x2256809Files = r.files;
        for (var i = 0; i < r.files.length; i++) {
            var f = r.files[i], b = f.sizeBytes;
            var size = b < 1024 ? b + ' B' : b < 1048576 ? Math.round(b / 1024) + ' KB' : (b / 1048576).toFixed(1) + ' MB';
            var row = document.createElement('div');
            row.className = 'checkbox';
            var label = document.createElement('label');
            var tick = document.createElement('input');
            tick.type = 'checkbox';
            tick.id = 'x2256809_file_' + i;
            label.appendChild(tick);
            label.appendChild(document.createTextNode(' ' + f.name + ' (' + size + ', on ' + f.from + ')'));
            row.appendChild(label);
            box.appendChild(row);
        }
        gel('x2256809_send_ok').disabled = false;
    });
})();

function x2256809SendFilesOk() {
    var error = gel('x2256809_send_error');
    var text = (gel('x2256809_send_text').value || '').trim();
    var ids = [];
    for (var i = 0; i < x2256809Files.length; i++)
        if (gel('x2256809_file_' + i).checked)
            ids.push(x2256809Files[i].id);
    if (!ids.length) {
        error.innerText = 'Choose at least one file.';
        return;
    }
    if (!text) {
        error.innerText = 'Fill in: Description';
        return;
    }
    error.innerText = '';
    gel('x2256809_send_ok').disabled = true;
    x2256809FilesCall('ajaxSend', { sysparm_attachment_ids: ids.join(','), sysparm_text: text }, function(r) {
        // Nothing reached TSANet: the dialog stays open with the choices kept.
        if (r.error && r.retry) {
            error.innerText = r.error;
            gel('x2256809_send_ok').disabled = false;
            return;
        }
        GlideModal.get().destroy();
        g_form.clearMessages();
        if (r.error)
            return g_form.addErrorMessage(x2256809Esc(r.error));
        for (var m = 0; m < r.results.length; m++) {
            if (r.results[m].sent)
                g_form.addInfoMessage('Sent to the partner: ' + x2256809Esc(r.results[m].fileName));
            else
                g_form.addErrorMessage('Not sent: ' + x2256809Esc(r.results[m].fileName + '. ' + r.results[m].message));
        }
    });
}`,
})

// The dialog page is for the same users as the right-click item that opens it, also when its URL is
// opened directly, like the Accept dialog's.
Acl({
    $id: Now.ID['acl_page_send_files_dialog_read'],
    type: 'ui_page',
    name: 'x_2256809_connect_send_files_dialog',
    operation: 'read',
    roles: [userRole],
})
