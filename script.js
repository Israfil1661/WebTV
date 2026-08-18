(function() {
    'use strict';

    // ----- DOM refs -----
    const channelListDiv = document.getElementById('channelList');
    const channelContainer = document.getElementById('channelContainer');
    const searchToggleBtn = document.getElementById('searchToggleBtn');
    const searchBox = document.getElementById('searchBox');
    const headerLeft = document.querySelector('.header-left');
    const searchWrapper = document.querySelector('.search-wrapper');
    const playerContainer = document.getElementById('playerContainer');
    const video = document.getElementById('videoPlayer');
    const loadingOverlay = document.getElementById('loadingOverlay');
    const noSignalOverlay = document.getElementById('noSignalOverlay');
    const channelNameSpan = document.getElementById('channelName');
    const topBar = document.getElementById('topBar');
    const controls = document.getElementById('controls');
    const backBtn = document.getElementById('backBtn');
    const playBtn = document.getElementById('playBtn');
    const fullscreenBtn = document.getElementById('fullscreenBtn');
    const settingsBtn = document.getElementById('settingsBtn');
    const settingsPanel = document.getElementById('settingsPanel');
    const closeSettings = document.getElementById('closeSettings');

    // Settings elements
    const aspectRatio = document.getElementById('aspectRatio');
    const volumeSlider = document.getElementById('volumeSlider');
    const volumeValue = document.getElementById('volumeValue');
    const brightnessSlider = document.getElementById('brightnessSlider');
    const brightnessValue = document.getElementById('brightnessValue');
    const playbackSpeed = document.getElementById('playbackSpeed');
    const smartEnhanceBtn = document.getElementById('smartEnhance');
    const decoderMode = document.getElementById('decoderMode');
    const backgroundPlayBtn = document.getElementById('backgroundPlay');

    let hls = null;
    let isPlaying = false;
    let controlsTimer = null;
    let currentChannelUrl = '';
    let isNoSignalShowing = false;
    let allChannels = [];
    let scanInterval = null;
    let isScanning = false;
    let isSmartEnhance = false;
    let isBackgroundPlay = false;
    let isSearchOpen = false;

    const PLAYLIST_URL = 'https://raw.githubusercontent.com/shidul100/Iptv/refs/heads/main/playlist.m3u';

    // ===== 1. Load playlist =====
    async function loadPlaylist() {
        try {
            const res = await fetch(PLAYLIST_URL);
            const text = await res.text();
            const channels = parseM3U8(text);
            allChannels = channels;
            renderChannels(allChannels);
            setTimeout(() => {
                scanAllChannels();
                if (scanInterval) clearInterval(scanInterval);
                scanInterval = setInterval(scanAllChannels, 120000);
            }, 500);
        } catch (err) {
            channelContainer.innerHTML = `<p style="color:#ff5e6b; text-align:center; margin-top:40px;">❌ Failed to load playlist: ${err.message}</p>`;
        }
    }

    // ===== 2. M3U8 parser =====
    function parseM3U8(data) {
        const lines = data.split('\n');
        const channels = [];
        let current = null;
        for (let line of lines) {
            line = line.trim();
            if (!line) continue;
            if (line.startsWith('#EXTINF:')) {
                const logoMatch = line.match(/tvg-logo="([^"]*)"/);
                const groupMatch = line.match(/group-title="([^"]*)"/);
                const nameMatch = line.match(/,([^,]*)$/);
                current = {
                    name: nameMatch ? nameMatch[1].trim() : 'Channel',
                    logo: logoMatch ? logoMatch[1] : '',
                    group: groupMatch ? groupMatch[1] : 'Other',
                    url: '',
                    status: 'unknown'
                };
            } else if (line.startsWith('http') && current) {
                current.url = line;
                if (current.url) channels.push({ ...current });
                current = null;
            }
        }
        return channels;
    }

    // ===== 3. Render channels =====
    function renderChannels(channels) {
        if (!channels.length) {
            channelContainer.innerHTML = '<p style="color:#5a7a9a; text-align:center; margin-top:40px;">No channels found.</p>';
            return;
        }
        let html = '';
        channels.forEach((ch, index) => {
            const serial = index + 1;
            const logo = ch.logo || 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 24 24" fill="white"%3E%3Crect width="24" height="24" rx="6" fill="%23d0d5dd"/%3E%3Ctext x="12" y="17" font-size="14" text-anchor="middle" fill="%235a7a9a" font-weight="bold"%3ETV%3C/text%3E%3C/svg%3E';
            let lightClass = 'status-light';
            if (ch.status === 'online') lightClass += ' on';
            else if (ch.status === 'offline') lightClass += ' off';
            html += `
                <div class="channel-item" data-url="${ch.url}" data-name="${ch.name}" data-index="${index}">
                    <span class="serial">${serial}</span>
                    <img class="logo" src="${logo}" alt="${ch.name}" loading="lazy" 
                         onerror="this.src='data:image/svg+xml,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 width=%2244%22 height=%2244%22 viewBox=%220 0 24 24%22 fill=%22white%22%3E%3Crect width=%2224%22 height=%2224%22 rx=%226%22 fill=%22%23d0d5dd%22/%3E%3Ctext x=%2212%22 y=%2217%22 font-size=%2214%22 text-anchor=%22middle%22 fill=%22%235a7a9a%22 font-weight=%22bold%22%3ETV%3C/text%3E%3C/svg%3E'">
                    <span class="channel-name">${ch.name}</span>
                    <span class="channel-group">${ch.group}</span>
                    <span class="${lightClass}" data-index="${index}"></span>
                </div>
            `;
        });
        channelContainer.innerHTML = html;
        document.querySelectorAll('.channel-item').forEach(item => {
            item.addEventListener('click', function(e) {
                const url = this.dataset.url;
                const name = this.dataset.name;
                if (url) playChannel(url, name);
            });
        });
    }

    // ===== 4. Update light =====
    function updateLight(index, status) {
        const light = document.querySelector(`.status-light[data-index="${index}"]`);
        if (!light) return;
        light.classList.remove('on', 'off');
        if (status === 'online') light.classList.add('on');
        else if (status === 'offline') light.classList.add('off');
        if (allChannels[index]) allChannels[index].status = status;
    }

    // ===== 5. Scan all channels =====
    async function scanAllChannels() {
        if (isScanning) return;
        isScanning = true;
        console.log('🔄 Scanning...');
        const promises = allChannels.map((ch, idx) => {
            return new Promise((resolve) => {
                if (!ch.url) { updateLight(idx, 'offline'); resolve(); return; }
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), 4000);
                fetch(ch.url, { method: 'HEAD', signal: controller.signal, mode: 'no-cors' })
                .then(res => { clearTimeout(timeout); updateLight(idx, 'online'); resolve(); })
                .catch(err => { clearTimeout(timeout); updateLight(idx, 'offline'); resolve(); });
            });
        });
        await Promise.allSettled(promises);
        isScanning = false;
        console.log('✅ Scan complete.');
    }

    // ===== 6. সার্চ বন্ধ করার ফাংশন (আপডেটেড) =====
    function closeSearch() {
        if (!isSearchOpen) return;
        isSearchOpen = false;
        searchBox.classList.remove('open');
        searchWrapper.classList.remove('open');
        headerLeft.classList.remove('shrink');
        
        // 🔥 লেখা ক্লিয়ার করুন
        searchBox.value = '';
        // 🔥 ম্যানুয়ালি ইনপুট ইভেন্ট ট্রিগার করুন, যাতে ফিল্টার রিসেট হয়
        searchBox.dispatchEvent(new Event('input', { bubbles: true }));
        
        searchBox.blur();
        searchToggleBtn.textContent = '🔍';
        // সব চ্যানেল দেখান (ইতিমধ্যে ইনপুট ইভেন্টে হয়ে যাবে, তবে নিশ্চিত করতে আবার কল)
        renderChannels(allChannels);
    }

    // ===== 7. Search Toggle =====
    searchToggleBtn.addEventListener('click', function(e) {
        e.stopPropagation();
        if (isSearchOpen) {
            closeSearch();
            return;
        }
        isSearchOpen = true;
        searchBox.classList.add('open');
        searchWrapper.classList.add('open');
        headerLeft.classList.add('shrink');
        searchBox.focus();
        this.textContent = '✕';
    });

    // ===== 8. Search Filter =====
    searchBox.addEventListener('input', function() {
        const query = this.value.trim().toLowerCase();
        if (!query) {
            renderChannels(allChannels);
            return;
        }
        const filtered = allChannels.filter((ch, idx) => {
            const serial = (idx + 1).toString();
            return serial.includes(query) || ch.name.toLowerCase().includes(query);
        });
        renderChannels(filtered);
    });

    // Escape কী চাপলে সার্চ বন্ধ
    searchBox.addEventListener('keydown', function(e) {
        if (e.key === 'Escape') {
            closeSearch();
        }
    });

    // ===== 9. ডকুমেন্টে ক্লিক করলে সার্চ বন্ধ (বাইরে ক্লিক) =====
    document.addEventListener('click', function(e) {
        if (isSearchOpen && !e.target.closest('.search-wrapper')) {
            closeSearch();
        }
    });

    // ===== 10. Play channel =====
    function playChannel(url, name) {
        if (!url) return;
        if (isSearchOpen) closeSearch();

        currentChannelUrl = url;
        channelNameSpan.textContent = name || 'Channel';
        noSignalOverlay.classList.remove('show');
        isNoSignalShowing = false;
        channelListDiv.style.display = 'none';
        playerContainer.style.display = 'block';

        if (hls) { hls.destroy(); hls = null; }
        video.pause();
        video.removeAttribute('src');
        video.load();

        loadingOverlay.style.display = 'block';
        isPlaying = false;
        playBtn.textContent = '▶';

        if (window.Hls && Hls.isSupported()) {
            hls = new Hls({ enableWorker: true, lowLatencyMode: true });
            hls.loadSource(url);
            hls.attachMedia(video);
            hls.on(Hls.Events.MANIFEST_PARSED, () => {
                loadingOverlay.style.display = 'none';
                video.play().then(() => {
                    isPlaying = true;
                    playBtn.textContent = '⏸';
                    showControls(false);
                    applySettings();
                }).catch(() => {
                    loadingOverlay.style.display = 'none';
                    showNoSignal();
                });
            });
            hls.on(Hls.Events.ERROR, (e, data) => {
                if (data.fatal) {
                    loadingOverlay.style.display = 'none';
                    showNoSignal();
                    hls.destroy(); hls = null;
                }
            });
        } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = url;
            loadingOverlay.style.display = 'none';
            video.play().then(() => {
                isPlaying = true;
                playBtn.textContent = '⏸';
                applySettings();
            }).catch(() => {
                loadingOverlay.style.display = 'none';
                showNoSignal();
            });
        } else {
            loadingOverlay.style.display = 'none';
            showNoSignal();
        }
    }

    function showNoSignal() {
        noSignalOverlay.classList.add('show');
        isNoSignalShowing = true;
        showControls(true);
    }

    // ===== 11. Controls show/hide =====
    function showControls(force = false) {
        topBar.classList.add('active');
        controls.classList.add('active');
        if (controlsTimer) clearTimeout(controlsTimer);
        if (!force) {
            controlsTimer = setTimeout(() => {
                topBar.classList.remove('active');
                controls.classList.remove('active');
            }, 3500);
        }
    }
    playerContainer.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        showControls(false);
    });
    playerContainer.addEventListener('touchstart', (e) => {
        if (e.target.closest('button')) return;
        showControls(false);
    });

    // ===== 12. Back button =====
    backBtn.addEventListener('click', async (e) => {
        e.stopPropagation();
        if (document.fullscreenElement) {
            try {
                if (document.exitFullscreen) await document.exitFullscreen();
                else if (document.webkitExitFullscreen) await document.webkitExitFullscreen();
                else if (document.msExitFullscreen) await document.msExitFullscreen();
            } catch (err) {}
        }
        if (hls) { hls.destroy(); hls = null; }
        video.pause();
        video.removeAttribute('src');
        video.load();
        noSignalOverlay.classList.remove('show');
        isNoSignalShowing = false;
        settingsPanel.classList.remove('open');
        playerContainer.style.display = 'none';
        channelListDiv.style.display = 'flex';
        if (isSearchOpen) closeSearch();
    });

    // ===== 13. Play/Pause =====
    playBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (isNoSignalShowing) return;
        if (video.paused) {
            video.play().then(() => { isPlaying = true; playBtn.textContent = '⏸'; });
        } else {
            video.pause();
            isPlaying = false;
            playBtn.textContent = '▶';
        }
        showControls(false);
    });

    // ===== 14. Fullscreen =====
    fullscreenBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        const el = playerContainer;
        if (!document.fullscreenElement) {
            if (el.requestFullscreen) el.requestFullscreen();
            else if (el.webkitRequestFullscreen) el.webkitRequestFullscreen();
            else if (el.msRequestFullscreen) el.msRequestFullscreen();
        } else {
            if (document.exitFullscreen) document.exitFullscreen();
            else if (document.webkitExitFullscreen) document.webkitExitFullscreen();
            else if (document.msExitFullscreen) document.msExitFullscreen();
        }
    });

    // ===== 15. Settings Toggle =====
    settingsBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        settingsPanel.classList.toggle('open');
        showControls(true);
    });
    closeSettings.addEventListener('click', () => {
        settingsPanel.classList.remove('open');
    });

    // ===== 16. Settings Controls =====
    volumeSlider.addEventListener('input', function() {
        const val = this.value;
        volumeValue.textContent = val + '%';
        video.volume = val / 100;
    });
    brightnessSlider.addEventListener('input', function() {
        const val = this.value;
        brightnessValue.textContent = val + '%';
        video.style.filter = `brightness(${val}%)`;
    });
    aspectRatio.addEventListener('change', function() {
        applyAspectRatio(this.value);
    });
    function applyAspectRatio(mode) {
        const ratios = {
            'default': 'contain',
            '16:9': '16/9',
            '4:3': '4/3',
            '21:9': '21/9',
            'fill': 'fill'
        };
        if (mode === 'fill') {
            video.style.objectFit = 'fill';
            video.style.aspectRatio = 'auto';
        } else if (mode === 'default') {
            video.style.objectFit = 'contain';
            video.style.aspectRatio = 'auto';
        } else {
            video.style.aspectRatio = ratios[mode] || 'auto';
            video.style.objectFit = 'contain';
        }
    }
    playbackSpeed.addEventListener('change', function() {
        video.playbackRate = parseFloat(this.value);
    });
    smartEnhanceBtn.addEventListener('click', function() {
        isSmartEnhance = !isSmartEnhance;
        this.textContent = isSmartEnhance ? '🔘 On' : '🔘 Off';
        this.classList.toggle('on', isSmartEnhance);
    });
    decoderMode.addEventListener('change', function() {
        console.log('Decoder mode changed to:', this.value);
    });
    backgroundPlayBtn.addEventListener('click', function() {
        isBackgroundPlay = !isBackgroundPlay;
        this.textContent = isBackgroundPlay ? '🔘 On' : '🔘 Off';
        this.classList.toggle('on', isBackgroundPlay);
        if (isBackgroundPlay) {
            video.setAttribute('playsinline', '');
        } else {
            video.removeAttribute('playsinline');
        }
    });

    function applySettings() {
        video.volume = volumeSlider.value / 100;
        video.style.filter = `brightness(${brightnessSlider.value}%)`;
        applyAspectRatio(aspectRatio.value);
        video.playbackRate = parseFloat(playbackSpeed.value);
    }

    // ===== 17. End =====
    video.addEventListener('ended', () => {
        isPlaying = false;
        playBtn.textContent = '▶';
        showControls(false);
    });

    loadPlaylist();
})();