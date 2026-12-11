/**
 * TSANetAttachments - sends files from a TSANet Case to the partner through TSANet (v1 forward).
 *
 * TSANet doesn't store files: it forwards each one to the storage TSANet set up for each member, and
 * answers 200 with one result per file (receiverStatus SUCCESS, or e.g. CONFIG_MISSING with a message).
 * The files are attachments of the TSANet Case or of its linked case or incident. A file that reached the
 * partner and came from the linked record is copied to the TSANet Case, so the TSANet Case shows what
 * was shared, and the linked record's work notes name the files sent.
 *
 * The multipart body is built as base64 and written as a temporary attachment, which the client sends
 * as the body: a script string can't hold binary bytes. Base64 pieces join cleanly only at 3-byte
 * boundaries, so the text before each file is padded to one (an ignored X-Pad part header) and a file's
 * last 1-2 bytes are decoded and carried into the text that follows. No file is ever decoded whole.
 */
var TSANetAttachments = Class.create();
TSANetAttachments.prototype = Object.extendsObject(global.AbstractAjaxProcessor, {
    CASE_TABLE: 'x_2256809_connect_case',
    // The same rule as Create note: TSANet takes updates on an accepted request, or one asking for information.
    SENDABLE: ['ACCEPTED', 'INFORMATION'],
    MAX_TEXT: 5000,
    B64: 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/',

    /** GlideAjax: send files. Parameters sysparm_case_id, sysparm_attachment_ids (comma-separated), sysparm_text. */
    ajaxSend: function() {
        var self = this;
        return this._answer(function() {
            return self.send(self.getParameter('sysparm_case_id'),
                String(self.getParameter('sysparm_attachment_ids') || '').split(','), self.getParameter('sysparm_text'));
        });
    },

    /** Sends the attachments; returns { results: [{ fileName, sent, message }] }. */
    send: function(caseSysId, attachmentIds, description) {
        var tsanetCase = this._read(caseSysId);
        description = String(description || '').trim();
        if (!description)
            throw this._inputError('Fill in a description.');
        if (description.length > this.MAX_TEXT)
            throw this._inputError('The description can be up to ' + this.MAX_TEXT + ' characters.');
        var files = this._files(tsanetCase, attachmentIds);

        var sa = new GlideSysAttachment();
        var boundary = gs.generateGUID();
        var bodyId = null;
        var results;
        try {
            var body = this._body(sa, boundary, description, files);
            bodyId = sa.writeBase64(tsanetCase, 'tsanet-upload-' + boundary + '.bin', 'application/octet-stream', body);
            if (!bodyId)
                throw this._client()._error('The files could not be prepared for sending', 0);
            results = this._client().uploadAttachments(tsanetCase.getValue('token'), bodyId, boundary, {
                description: description,
                files: files.map(function(f) { return f.name; }),
            });
        } finally {
            // The temporary body never stays on the TSANet Case, whatever happened.
            if (bodyId)
                sa.deleteAttachment(bodyId);
        }
        if (!Array.isArray(results))
            throw this._client()._error('TSANet answered without the file results', 0);
        return { results: this._keep(tsanetCase, files, results) };
    },

    /** The TSANet Case, read as the signed-in user, if TSANet takes files on it. */
    _read: function(sysId) {
        var gr = new GlideRecordSecure(this.CASE_TABLE);
        if (!/^[0-9a-f]{32}$/.test(String(sysId || '')) || !gr.get(sysId))
            throw this._inputError('The TSANet Case could not be read.');
        if (!gr.getValue('token'))
            throw this._inputError('This TSANet Case has no TSANet request yet.');
        if (this.SENDABLE.indexOf(gr.getValue('status')) < 0)
            throw this._inputError('Files can be sent only on an accepted request or one asking for information. This one is ' +
                gr.getDisplayValue('status') + '.');
        return gr;
    },

    /** The chosen attachments, each of the TSANet Case or of its linked record (read as the user). */
    _files: function(tsanetCase, ids) {
        var owners = {};
        owners[tsanetCase.getUniqueValue()] = true;
        var host = tsanetCase.getValue('host_record') && new TSANetHostRecords().linked(tsanetCase.getValue('host_record'), true);
        if (host)
            owners[host.getUniqueValue()] = true;
        var files = [], seen = {};
        (ids || []).forEach(function(id) {
            id = String(id || '').trim();
            if (!id || seen[id])
                return;
            seen[id] = true;
            var a = new GlideRecord('sys_attachment');
            if (!/^[0-9a-f]{32}$/.test(id) || !a.get(id) || !owners[a.getValue('table_sys_id')])
                throw this._inputError('A chosen file is not attached to this TSANet Case or its linked record.');
            files.push({ attachment: a, name: a.getValue('file_name'), type: a.getValue('content_type') || 'application/octet-stream',
                fromHost: a.getValue('table_sys_id') != tsanetCase.getUniqueValue() });
        }, this);
        if (!files.length)
            throw this._inputError('Choose at least one file.');
        return files;
    },

    /** The multipart body as base64: the description part, then one "files" part per file. */
    _body: function(sa, boundary, description, files) {
        var out = [], carry = [], self = this;
        var text = function(s) {
            var bytes = carry.concat(self._utf8(s));
            var whole = bytes.length - bytes.length % 3;
            out.push(self._encode(bytes.slice(0, whole)));
            carry = bytes.slice(whole);
        };
        text('--' + boundary + '\r\nContent-Disposition: form-data; name="description"\r\n\r\n' + description + '\r\n');
        files.forEach(function(f) {
            var name = f.name.replace(/["\r\n\\]/g, '_');
            var head = '--' + boundary + '\r\nContent-Disposition: form-data; name="files"; filename="' + name +
                '"\r\nContent-Type: ' + f.type + '\r\n';
            // "X-Pad: x\r\n" is 10 bytes (1 mod 3), "X-Pad: xx\r\n" 11 (2 mod 3): pad the text to a 3-byte boundary.
            var pad = (3 - (carry.length + self._utf8(head + '\r\n').length) % 3) % 3;
            text(head + (pad ? 'X-Pad: ' + (pad == 1 ? 'x' : 'xx') + '\r\n' : '') + '\r\n');
            var b64 = String(sa.getContentBase64(f.attachment) || '').replace(/\s/g, '');
            f.base64 = b64;
            // A padded last quartet holds the file's last 1 or 2 bytes: carry them into the next text.
            var tail = b64.indexOf('=') >= 0 ? b64.length - 4 : b64.length;
            out.push(b64.substring(0, tail));
            carry = tail < b64.length ? self._decode(b64.substring(tail)) : [];
            text('\r\n');
        });
        text('--' + boundary + '--\r\n');
        out.push(this._encode(carry));
        return out.join('');
    },

    /** Copies each file that reached the partner from the linked record to the TSANet Case, and notes the send. */
    _keep: function(tsanetCase, files, results) {
        var sa = new GlideSysAttachment(), sent = [];
        var answer = results.map(function(r) {
            var ok = r && r.receiverStatus == 'SUCCESS';
            var file = files.filter(function(f) { return f.name == (r && r.fileName); })[0];
            if (ok && file) {
                sent.push(file.name);
                if (file.fromHost) {
                    try {
                        sa.writeBase64(tsanetCase, file.name, file.type, file.base64);
                    } catch (e) {
                        gs.warn('[TSANet] Sent ' + file.name + ' but could not copy it to the TSANet Case: ' + e.message);
                    }
                }
            }
            return { fileName: String((r && r.fileName) || ''), sent: ok,
                message: ok ? '' : String((r && (r.receiverMessage || r.receiverStatus)) || 'Not sent') };
        });
        if (sent.length) {
            var partner = tsanetCase.getValue(tsanetCase.getValue('direction') == 'OUTBOUND' ? 'received_company_name' : 'submitted_company_name');
            new TSANetCaseStore().noteOnHost(tsanetCase.getUniqueValue(), 'Files sent to ' + (partner || 'the partner') +
                ' on ' + tsanetCase.getValue('number') + ': ' + sent.join(', '));
        }
        return answer;
    },

    /** The UTF-8 bytes of a string. */
    _utf8: function(s) {
        var bin = unescape(encodeURIComponent(String(s))), bytes = [];
        for (var i = 0; i < bin.length; i++)
            bytes.push(bin.charCodeAt(i));
        return bytes;
    },

    _encode: function(bytes) {
        var s = '', A = this.B64;
        for (var i = 0; i < bytes.length; i += 3) {
            var n = (bytes[i] << 16) | ((bytes[i + 1] || 0) << 8) | (bytes[i + 2] || 0);
            s += A.charAt(n >> 18) + A.charAt((n >> 12) & 63) +
                (i + 1 < bytes.length ? A.charAt((n >> 6) & 63) : '=') + (i + 2 < bytes.length ? A.charAt(n & 63) : '=');
        }
        return s;
    },

    /** One padded base64 quartet to its 1 or 2 bytes. */
    _decode: function(quartet) {
        var A = this.B64, n = 0;
        for (var i = 0; i < 4; i++)
            n = (n << 6) | (quartet.charAt(i) == '=' ? 0 : A.indexOf(quartet.charAt(i)));
        var bytes = [(n >> 16) & 255];
        if (quartet.charAt(2) != '=')
            bytes.push((n >> 8) & 255);
        return bytes;
    },

    /** Runs one action for GlideAjax: the result, or the message the agent sees, as JSON. */
    _answer: function(fn) {
        try {
            return JSON.stringify(fn());
        } catch (e) {
            // retry: nothing reached TSANet, so sending again is safe; otherwise TSANet may have the files.
            var refused = e.inputError || (e.status >= 400 && e.status < 500 && e.status != 401 && e.status != 403);
            return JSON.stringify({ error: String(e.message || e).replace(/^TSANet: /, ''), retry: !!refused });
        }
    },

    _client: function() {
        if (!this.client)
            this.client = new TSANetClient();
        return this.client;
    },

    _inputError: function(message) {
        var e = new Error(message);
        e.inputError = true;
        return e;
    },

    type: 'TSANetAttachments'
});
