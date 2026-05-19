/**
 * components/toast.js — Toast notifications and haptic feedback
 */
function showToast(message, type, duration) {
    type = type || '';
    duration = duration || 2500;
    document.querySelectorAll('.toast').forEach(function(t) { t.remove(); });

    var toast = document.createElement('div');
    toast.className = 'toast' + (type ? ' toast-' + type : '');
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(function() {
        toast.classList.add('toast-out');
        setTimeout(function() { toast.remove(); }, 300);
    }, duration);
}

function haptic(type) {
    if (!navigator.vibrate) return;
    switch (type) {
        case 'tap': navigator.vibrate(8); break;
        case 'drop': navigator.vibrate(15); break;
        case 'save': navigator.vibrate([30, 50, 30]); break;
        case 'letter': navigator.vibrate([10, 80, 10]); break;
        case 'reply': navigator.vibrate([8, 40, 8, 40, 8]); break;
        case 'swipe': navigator.vibrate(12); break;
        case 'heart': navigator.vibrate([15, 30, 25]); break;
        case 'error': navigator.vibrate([50, 30, 50]); break;
    }
}
