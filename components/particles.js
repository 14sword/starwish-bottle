/**
 * components/particles.js — Particle animations
 */
var _particleCount = 0;
var _maxParticles = 30;
var _lastParticleTime = 0;

function spawnTypingParticle(input) {
    var now = Date.now();
    if (now - _lastParticleTime < 60) return;
    _lastParticleTime = now;
    if (_particleCount >= _maxParticles) return;
    var rect = input.getBoundingClientRect();
    var particle = document.createElement('div');
    particle.style.cssText = 'position:fixed;pointer-events:none;width:4px;height:4px;border-radius:50%;z-index:999;transition:all 0.8s ease-out;opacity:1;';

    var moodColors = {
        vent: '#5c7cfa', overthink: '#748ffc', fear: '#9775fa',
        push: '#ffa94d', reassure: '#ffd43b', curious: '#69db7c'
    };
    particle.style.background = moodColors[state.mood] || 'var(--warm)';

    particle.style.left = (rect.left + rect.width * 0.3 + Math.random() * rect.width * 0.4) + 'px';
    particle.style.top = (rect.top + 10) + 'px';
    document.body.appendChild(particle);
    _particleCount++;

    requestAnimationFrame(function() {
        particle.style.transform = 'translateY(-' + (40 + Math.random() * 30) + 'px) scale(0)';
        particle.style.opacity = '0';
    });
    setTimeout(function() { particle.remove(); _particleCount--; }, 800);
}

function startBottleBreathing() {
    var scene = $('#bottle-scene');
    if (scene) scene.classList.add('breathing');
}

function stopBottleBreathing() {
    var scene = $('#bottle-scene');
    if (scene) scene.classList.remove('breathing');
}
