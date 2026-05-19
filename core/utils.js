/**
 * core/utils.js — Date formatting, user IDs, storage keys
 */
function _getLocale() {
    var lang = typeof I18n !== 'undefined' ? I18n.getLang() : 'zh';
    return { zh: 'zh-CN', en: 'en-US', ja: 'ja-JP', ko: 'ko-KR', es: 'es-ES', fr: 'fr-FR' }[lang] || 'zh-CN';
}

function _fmtDate(d, withTime) {
    var s = d.toLocaleDateString(_getLocale(), { month: 'long', day: 'numeric' });
    if (withTime) s += ' ' + d.getHours().toString().padStart(2, '0') + ':' + d.getMinutes().toString().padStart(2, '0');
    return s;
}

function getCurrentUserId() {
    var user = UserSystem.getUser();
    return user ? user.id : 'guest';
}

function getUserStorageKey(suffix) {
    return 'starwish_' + getCurrentUserId() + '_' + suffix;
}

function focusInput(el) {
    el.focus();
    if (window.visualViewport) {
        var onResize = function() {
            if (window.visualViewport.height < window.innerHeight * 0.75) {
                el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                window.visualViewport.removeEventListener('resize', onResize);
            }
        };
        window.visualViewport.addEventListener('resize', onResize);
        setTimeout(function() {
            window.visualViewport.removeEventListener('resize', onResize);
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 500);
    } else {
        setTimeout(function() {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 300);
    }
}
