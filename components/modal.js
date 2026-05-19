/**
 * components/modal.js — Modal dialogs (confirm, prompt)
 */
function showConfirm(title, opts) {
    return new Promise(function(resolve) {
        var overlay = $('#modal-confirm');
        var titleEl = $('#modal-confirm-title');
        var descEl = $('#modal-confirm-desc');
        var okBtn = $('#modal-confirm-ok');
        var cancelBtn = $('#modal-confirm-cancel');
        titleEl.textContent = title;
        descEl.textContent = (opts && opts.desc) || '';
        descEl.style.display = (opts && opts.desc) ? '' : 'none';
        okBtn.textContent = (opts && opts.confirmText) || I18n.t('modal.confirm');
        okBtn.className = 'modal-confirm-btn' + ((opts && opts.danger) ? ' danger' : '');
        overlay.classList.add('show');
        okBtn.focus();
        function cleanup() {
            overlay.classList.remove('show');
            okBtn.removeEventListener('click', onOk);
            cancelBtn.removeEventListener('click', onCancel);
            overlay.removeEventListener('click', onBg);
        }
        function onOk() { cleanup(); resolve(true); }
        function onCancel() { cleanup(); resolve(false); }
        function onBg(e) { if (e.target === overlay) { cleanup(); resolve(false); } }
        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        overlay.addEventListener('click', onBg);
    });
}

function showPrompt(title, opts) {
    return new Promise(function(resolve) {
        var overlay = $('#modal-prompt');
        var titleEl = $('#modal-prompt-title');
        var input = $('#modal-prompt-input');
        var okBtn = $('#modal-prompt-ok');
        var cancelBtn = $('#modal-prompt-cancel');
        titleEl.textContent = title;
        input.value = (opts && opts.default) || '';
        input.placeholder = (opts && opts.placeholder) || '';
        overlay.classList.add('show');
        input.focus();
        function cleanup() {
            overlay.classList.remove('show');
            okBtn.removeEventListener('click', onOk);
            cancelBtn.removeEventListener('click', onCancel);
            overlay.removeEventListener('click', onBg);
        }
        function onOk() { cleanup(); resolve(input.value); }
        function onCancel() { cleanup(); resolve(null); }
        function onBg(e) { if (e.target === overlay) { cleanup(); resolve(null); } }
        okBtn.addEventListener('click', onOk);
        cancelBtn.addEventListener('click', onCancel);
        overlay.addEventListener('click', onBg);
    });
}
