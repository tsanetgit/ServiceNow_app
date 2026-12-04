/**
 * TSANetInformation - the server side of Request information, Send information and Close request on a
 * TSANet Case: the one-step answers on a request after it was sent.
 *
 * Request information: on a request we received that is still Open, we ask the submitting partner for
 * more information (TSANet's Respond screen offers it next to Accept). Send information: on a request we
 * submitted that the partner put in Information, we answer. The buttons call it through GlideAjax; the
 * request's direction, status and the text are checked here, TSANet's answer is stored through
 * TSANetCaseStore with the status TSANet returns, and the step reaches the linked case's work notes
 * through the existing response copy. Close request: on a request we submitted that the partner accepted,
 * we close it at TSANet (TSANet's guide: only the submitting side can close, after Accepted).
 */
var TSANetInformation = Class.create();
TSANetInformation.prototype = Object.extendsObject(global.AbstractAjaxProcessor, {
    CASE_TABLE: 'x_2256809_connect_case',
    // The API's limit for requestedInformation.
    MAX_TEXT: 5000,

    /** GlideAjax: ask the partner for information. Parameters sysparm_case_id, sysparm_text. */
    ajaxRequestInformation: function() {
        var self = this;
        return this._answer(function() {
            return self.requestInformation(self.getParameter('sysparm_case_id'), self.getParameter('sysparm_text'));
        });
    },

    /** GlideAjax: send the information the partner asked for. Parameters sysparm_case_id, sysparm_text. */
    ajaxSendInformation: function() {
        var self = this;
        return this._answer(function() {
            return self.sendInformation(self.getParameter('sysparm_case_id'), self.getParameter('sysparm_text'));
        });
    },

    /** GlideAjax: close the request at TSANet. Parameter sysparm_case_id. */
    ajaxClose: function() {
        var self = this;
        return this._answer(function() {
            return self.closeRequest(self.getParameter('sysparm_case_id'));
        });
    },

    /** Closes a request we submitted that the partner accepted. TSANet answers with the request, now Closed. */
    closeRequest: function(caseSysId) {
        var tsanetCase = this._read(caseSysId, 'OUTBOUND', 'ACCEPTED', 'Only a request we submitted that the partner accepted can be closed.');
        var dto = this._client().close(tsanetCase.getValue('token'));
        return this._store(dto, 'OUTBOUND');
    },

    /** Asks the submitting partner for more information on a received, still open request. */
    requestInformation: function(caseSysId, text) {
        var tsanetCase = this._read(caseSysId, 'INBOUND', 'OPEN', 'Information can be requested only on a request we received that is still Open.');
        text = this._text(text);
        var engineer = new TSANetEngineer().current();
        var dto = this._client().requestInformation(tsanetCase.getValue('token'), {
            engineerName: engineer.name,
            engineerEmail: engineer.email,
            engineerPhone: engineer.phone,
            requestedInformation: text,
        });
        return this._store(dto, 'INBOUND');
    },

    /** Sends the partner the information they asked for, on a request we submitted. */
    sendInformation: function(caseSysId, text) {
        var tsanetCase = this._read(caseSysId, 'OUTBOUND', 'INFORMATION', 'Information can be sent only on a request we submitted that the partner asked for information on.');
        text = this._text(text);
        var dto = this._client().respondInformation(tsanetCase.getValue('token'), { requestedInformation: text });
        return this._store(dto, 'OUTBOUND');
    },

    /** The TSANet Case, read as the signed-in user, if it has a TSANet request in the given direction and status. */
    _read: function(sysId, direction, status, message) {
        var gr = new GlideRecordSecure(this.CASE_TABLE);
        if (!/^[0-9a-f]{32}$/.test(String(sysId || '')) || !gr.get(sysId))
            throw this._inputError('The TSANet Case could not be read.');
        if (!gr.getValue('token'))
            throw this._inputError('This TSANet Case has no TSANet request yet.');
        if (gr.getValue('direction') != direction || gr.getValue('status') != status)
            throw this._inputError(message + ' This one is ' + gr.getDisplayValue('direction') + ', ' + gr.getDisplayValue('status') + '.');
        return gr;
    },

    _text: function(text) {
        text = String(text || '').trim();
        if (!text)
            throw this._inputError('Fill in the information.');
        if (text.length > this.MAX_TEXT)
            throw this._inputError('The text can be up to ' + this.MAX_TEXT + ' characters.');
        return text;
    },

    /** Stores TSANet's reply, so the TSANet Case shows the new status straight away. */
    _store: function(dto, direction) {
        if (!dto || !dto.token)
            throw this._client()._error('TSANet answered without the request', 0);
        var stored = new TSANetCaseStore().upsert(dto, null, direction);
        if (!stored) {
            // TSANet has the answer; the next sync run stores it.
            gs.error('[TSANet] Information on ' + dto.token + ' was sent to TSANet but could not be stored');
            throw this._client()._error('TSANet has it, but it could not be stored here yet. It will show after the next sync.', 0);
        }
        return { number: stored.number, status: dto.status };
    },

    /** Runs one action for GlideAjax: the result, or the message the agent sees, as JSON. */
    _answer: function(fn) {
        try {
            return JSON.stringify(fn());
        } catch (e) {
            // retry: nothing reached TSANet (our check refused the input, or TSANet refused the call), so
            // sending again is safe. Otherwise TSANet has it or may have it, and a resend could duplicate it.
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

    type: 'TSANetInformation'
});
