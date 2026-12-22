(() => {
  if (new URLSearchParams(location.search).get('immersePilot') !== '1') return;
  const traceStartup = new URLSearchParams(location.search).get('immerseStartupTrace') === '1';
  const startup = phase => {
    if (traceStartup) console.info('Immerse startup', phase, Math.round(performance.now()));
  };
  if (traceStartup) window.immerseStartupTrace = startup;
  startup('host');
  const traceReplay = new URLSearchParams(location.search).get('immerseReplayTrace') === '1';
  if (traceReplay) {
    const trace = new PerformanceObserver(list => {
      for (const entry of list.getEntries()) {
        const path = new URL(entry.name).pathname;
        const resource = path.match(/\/replay\/[a-f0-9]{48}\/(index\.m3u8|vod\d+\/seg\d+\.ts)$/)?.[1];
        if (resource) console.info('Immerse replay', resource, entry.responseStatus, Math.round(entry.duration));
      }
    });
    trace.observe({ type: 'resource' });
    for (const name of ['seeking', 'seeked', 'waiting', 'playing']) document.addEventListener(name, event => {
      const media = event.target;
      if (!(media instanceof HTMLVideoElement)) return;
      console.info('Immerse replay clock', name, media.currentTime.toFixed(2), media.readyState,
        JSON.stringify(Array.from({ length: media.buffered.length }, (_, i) => [media.buffered.start(i), media.buffered.end(i)])));
    }, true);
  }

  const itemId = /^[\da-f]{32}$/i;
  const curatedPilot = location.port === '4175' || new URLSearchParams(location.search).get('catalogue') === 'iptv';
  const fixtureChannels = new Set(['Geeta One London', 'Geeta One Northern Ireland', 'Geeta Sport', 'Geeta Arts']);
  const appUrl = '/search-workflow-experiment/interaction-refinement/index.html?page=home&preview=1&geeta=1';
  let frame;
  let phase = 'idle';
  let restoreTimer;
  let routeMonitor;
  let replaySetup;
  let resetReplaySettings;
  let stopReplay;
  let replayRelease;
  let playerFrame;
  let playerChrome;
  let returnHash;
  const playingRoute = () => /^#\/video(?:[/?]|$)/.test(location.hash);

  function releaseReplay() {
    if (!stopReplay) return;
    replayRelease = stopReplay();
    stopReplay = undefined;
  }

  function restore() {
    clearTimeout(restoreTimer);
    clearInterval(routeMonitor);
    replaySetup?.abort();
    replaySetup = undefined;
    resetReplaySettings?.();
    resetReplaySettings = undefined;
    releaseReplay();
    playerFrame?.remove();
    playerFrame = undefined;
    playerChrome = undefined;
    returnHash = undefined;
    document.body?.removeAttribute?.('data-immerse-player');
    phase = 'idle';
    if (frame) {
      frame.hidden = false;
      frame.contentWindow?.dispatchEvent(new Event('immerse-pilot-return'));
    }
  }

  function checkPlayerRoute() {
    if (playingRoute() && phase === 'opening') {
      phase = 'playing';
      clearTimeout(restoreTimer);
      if (playerChrome) openPlayerChrome();
    }
    else if (!playingRoute() && phase === 'playing') restore();
  }
  addEventListener('hashchange', checkPlayerRoute);
  addEventListener('popstate', checkPlayerRoute);
  addEventListener('pagehide', releaseReplay);

  function showNativePlayer() {
    frame.hidden = true;
    if (playerChrome) document.body.setAttribute('data-immerse-player', '');
    restoreTimer = setTimeout(restore, 60000);
    routeMonitor = setInterval(checkPlayerRoute, 150);
  }

  function openPlayerChrome() {
    playerFrame = document.createElement('iframe');
    playerFrame.title = 'Immerse player';
    playerFrame.src = appUrl + '&immersePlayer=1';
    playerFrame.allow = 'autoplay; fullscreen';
    Object.assign(playerFrame.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '10000', border: '0', background: 'transparent', colorScheme: 'normal' });
    playerFrame.addEventListener('load', () => playerFrame?.focus(), { once: true });
    document.body.append(playerFrame);
  }

  if (typeof document !== 'undefined' && document.head) {
    const style = document.createElement('style');
    style.textContent = 'body[data-immerse-player] :is(.geeta-player,.videoOsdBottom,.osdHeader,.upNextContainer,.syncPlayContainer,#videoOsdPage .osdControls){display:none!important}';
    document.head.append(style);
  }

  function connect({ playbackManager, ServerConnections }) {
    startup('Jellyfin bridge');
    const airings = new Map();
    let searchChannels = [];
    let searchFeeds = [];
    const recordedItems = new Set();
    const nativeRecordings = new Map();
    const recordingRouteUnavailable = Symbol();
    let nativeDvr;
    let preview;
    const currentClient = () => {
      const client = ServerConnections.currentApiClient();
      if (!client?.getCurrentUserId()) throw new Error('Sign in to Geeta Jellyfin to load the pilot.');
      return client;
    };
    const request = (path, params) => {
      const client = currentClient();
      return client.getJSON(client.getUrl(path, { userId: client.getCurrentUserId(), ...params }));
    };
    function controls(id, kind, title, episode) {
      const active = () => playbackManager.getCurrentPlayer?.();
      const video = () => {
        const elements = [...document.querySelectorAll('video')].reverse();
        return elements.find((element) => !element.paused && element.videoWidth) ??
          elements.find((element) => Boolean(element.currentSrc)) ?? elements[0];
      };
      const state = () => playbackManager.getPlayerState?.(active()) ?? {};
      let qualitySelection = 0;
      let defaultCeiling;
      let mediaStreams = [];
      if (kind !== 'replay') {
        void request(`Items/${id}/PlaybackInfo`).then((info) => {
          mediaStreams = (info.MediaSources ?? [])[0]?.MediaStreams ?? [];
        }).catch(() => {});
      }
      const elapsed = () => Number(playbackManager.currentTime?.(active()) ?? (video()?.currentTime || 0) * 1000) / 1000;
      let atEdge = true;
      const liveWindow = (element) => {
        const ranges = element?.seekable;
        if (!ranges?.length) return undefined;
        const beginning = ranges.start(0);
        const sync = active()?._hlsPlayer?.liveSyncPosition;
        const end = ranges.end(ranges.length - 1);
        const edge = Number.isFinite(sync) ? Math.max(beginning, Math.min(end, sync)) : Math.max(beginning, end - .4);
        const first = Math.max(beginning, edge - 10800);
        const lag = Math.max(0, edge - element.currentTime);
        const following = atEdge && !element.paused;
        const available = Array.from({ length: ranges.length }, (_, index) => [ranges.start(index), ranges.end(index)]);
        return { first, edge, behind: following ? 0 : lag, following, available };
      };
      return {
        id, kind, title, episode, profile: currentClient().getCurrentUserId(),
        recording: kind === 'live' ? { channel: id, request: (...args) => window.immerseGeetaPilot.record(...args) } : undefined,
        snapshot() {
          const element = video();
          const playback = state();
          const playing = playback.PlayState ?? {};
          const item = playback.NowPlayingItem ?? {};
          const mediaSource = active()?.streamInfo?.mediaSource ?? playbackManager.currentMediaSource?.(active());
          const streams = mediaSource?.MediaStreams?.length ? mediaSource.MediaStreams : item.MediaStreams?.length ? item.MediaStreams : mediaStreams;
          const window = kind === 'live' ? liveWindow(element) : undefined;
          const quality = element?.getVideoPlaybackQuality?.();
          const codec = streams.find((stream) => stream.Type === 'Video')?.Codec;
          const diagnostics = [
            ['Playback', playing.PlayMethod ?? (active()?._hlsPlayer ? 'HLS' : undefined)],
            ['Resolution', element?.videoWidth ? `${element.videoWidth} × ${element.videoHeight}` : undefined],
            ['Video codec', codec?.toUpperCase()], ['Container', mediaSource?.Container],
            ['Bitrate', mediaSource?.Bitrate ? `${(mediaSource.Bitrate / 1000000).toFixed(2)} Mbps` : undefined],
            ['Dropped frames', quality ? `${quality.droppedVideoFrames} / ${quality.totalVideoFrames}` : undefined],
          ].filter(([, value]) => value !== undefined);
          return { ready: (element?.readyState ?? 0) >= 2, failed: Boolean(element?.error), paused: element?.paused ?? playing.IsPaused ?? true,
            position: window?.following ? window.edge : kind === 'live' ? element?.currentTime ?? 0 : elapsed(), duration: item.RunTimeTicks ? item.RunTimeTicks / 10_000_000 :
              Number.isFinite(element?.duration) ? element.duration : 0,
            canSeek: kind !== 'live' || Boolean(window && window.edge - window.first >= 1), liveWindow: window, diagnostics,
            height: streams.find((stream) => stream.Type === 'Video')?.Height || element?.videoHeight,
            muted: element?.muted ?? false, volume: element?.volume ?? 1, speed: element?.playbackRate ?? 1,
            bitrate: qualitySelection || undefined,
            autoQuality: !qualitySelection,
            full: Boolean(document.fullscreenElement),
            title: title || item.Name || '',
            audio: streams.filter((stream) => stream.Type === 'Audio'), subtitles: streams.filter((stream) => stream.Type === 'Subtitle'),
            audioIndex: playing.AudioStreamIndex, subtitleIndex: playing.SubtitleStreamIndex ?? -1 };
        },
        toggle() {
          if (kind === 'live' && !video()?.paused) atEdge = false;
          const element = kind === 'replay' ? video() : undefined;
          if (!element) return playbackManager.playPause?.(active());
          if (element.paused) return element.play();
          element.pause();
        },
        seek(seconds) {
          const element = video();
          if (kind !== 'live') {
            const player = active();
            if (recordedItems.has(id) && element) {
              const offset = Number(player?._currentPlayOptions?.transcodingOffsetTicks || 0) / 10_000_000;
              const target = seconds - offset;
              for (let index = 0; index < element.seekable.length; index++) {
                if (target >= element.seekable.start(index) && target <= element.seekable.end(index)) {
                  element.currentTime = target;
                  return;
                }
              }
            }
            return playbackManager.seek?.(Math.round(seconds * 1000), player);
          }
          const window = liveWindow(element);
          if (!window) return;
          const ranges = element.seekable;
          for (let index = 0; index < ranges.length; index++) {
            if (ranges.start(index) <= seconds && seconds <= ranges.end(index)) {
              atEdge = seconds >= window.edge - 1;
              element.currentTime = seconds;
              return;
            }
          }
        },
        liveEdge() {
          const element = video();
          const window = liveWindow(element);
          if (window) { atEdge = true; element.currentTime = window.edge; }
          if (element?.paused) return element.play();
        },
        audio(index) { return playbackManager.setAudioStreamIndex?.(index, active()); },
        subtitles(index) { return playbackManager.setSubtitleStreamIndex?.(index, active()); },
        speed(value) { const element = video(); if (element) element.playbackRate = value; },
        quality: typeof playbackManager.setMaxStreamingBitrate === 'function' ? async (value) => {
          defaultCeiling ??= playbackManager.getMaxStreamingBitrate?.(active());
          await playbackManager.setMaxStreamingBitrate(value || defaultCeiling, active());
          qualitySelection = value;
        } : undefined,
        volume(value) { const element = video(); if (element) { element.volume = value; element.muted = value === 0; } },
        mute() { const element = video(); if (element) element.muted = !element.muted; },
        fullscreen() { return document.fullscreenElement ? document.exitFullscreen?.() : document.documentElement.requestFullscreen?.(); },
        async exit() {
          const previous = returnHash;
          if (document.fullscreenElement) await document.exitFullscreen?.().catch(() => {});
          let deadline;
          try {
            await Promise.race([
              Promise.resolve(playbackManager.stop?.(active())),
              new Promise((resolve) => { deadline = setTimeout(resolve, 2500); }),
            ]);
          } finally {
            clearTimeout(deadline);
            if (playingRoute()) location.replace(previous || '#/home');
            if (phase !== 'idle') restore();
          }
        },
      };
    }
    const library = (types, limit, parent) => request('Items', {
      Recursive: true, IncludeItemTypes: types, Fields: 'Overview,MediaStreams,MediaSources,Tags,Genres,People,DateCreated', Limit: limit, SortBy: 'DateCreated', SortOrder: 'Descending',
      ...(parent ? { ParentId: parent } : {}),
    });
    async function curatedLibrary() {
      const { Items = [] } = await request('UserViews');
      const folders = new Map(Items.filter(item => itemId.test(item.Id)).map(item => [item.Name, item.Id]));
      const movieFolder = folders.get('Immerse IPTV Movies') ?? folders.get('CandyCloud Trial Movies');
      const showFolder = folders.get('Immerse IPTV Series') ?? folders.get('CandyCloud Trial Shows');
      const [movies, shows] = await Promise.all([
        movieFolder ? library('Movie', 20, movieFolder) : {},
        showFolder ? library('Series', 20, showFolder) : {},
      ]);
      const episodes = [];
      const series = (shows.Items ?? []).filter(item => itemId.test(item.Id));
      for (let index = 0; index < series.length; index += 4) {
        const batch = await Promise.all(series.slice(index, index + 4).map(item => library('Episode', 24, item.Id)));
        batch.forEach((result, offset) => {
          const show = series[index + offset];
          episodes.push(...(result.Items ?? []).map(episode => ({ ...episode, SeriesMetadata: show })));
        });
      }
      return [movies, { Items: episodes }];
    }
    const onNow = () => {
      const now = new Date().toISOString();
      return request('LiveTv/Programs', { IsAiring: true, MinEndDate: now, MaxStartDate: now,
        Fields: 'Overview,MediaStreams,MediaSources', EnableTotalRecordCount: false, Limit: 512 });
    };
    const guide = async (path, params, body, keepalive = false, signal) => {
      const bridge = window.geetaGuideBridge;
      const headers = bridge?.headers?.();
      if (!headers) throw new Error('The Geeta Guide bridge is unavailable.');
      const route = '/web/geeta-guide/api/' + path + (params ? '?' + new URLSearchParams(params) : '');
      const response = await fetch(route, body ? { method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(body), keepalive, signal } : { headers, signal });
      if (traceReplay && path === 'replay' && !response.ok) console.info('Immerse replay admission status', response.status);
      if (path === 'record' && response.status === 404) {
        const error = await response.json().catch(() => undefined);
        if (error?.message === 'Guide endpoint unavailable.') throw recordingRouteUnavailable;
      }
      if (!response.ok) throw new Error('Geeta Guide request failed.');
      return response.json();
    };
    const listings = async (ids, start, end) => {
      const chunks = [];
      for (let index = 0; index < ids.length; index += 24) chunks.push(ids.slice(index, index + 24));
      const windows = await Promise.all(chunks.map((feeds) => guide('programmes', {
        from: new Date(start).toISOString(), to: new Date(end).toISOString(), feeds: feeds.join(','), artwork: '1',
      })));
      return windows.flat();
    };
    const canReplay = async (id) => {
      if (!itemId.test(id) || typeof window.geetaGuideBridge?.playReplay !== 'function') return false;
      const details = await guide('details', { kind: 'live', id }).catch(() => undefined);
      return details?.replay === true;
    };
    async function prepareArchive(source, headers) {
      if (source.container !== 'hls' || source.continuous) return;
      if (!/^[a-f0-9]{48}$/.test(source.ticket ?? '')) throw new Error('The replay ticket is invalid.');
      const base = `/web/geeta-guide/api/replay/${source.ticket}/`;
      const manifest = new URL(base + 'index.m3u8', location.origin);
      const load = (url) => fetch(url, { headers, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(16_000) });
      const playlist = await load(manifest);
      if (!playlist.ok) throw new Error('The replay playlist is unavailable.');
      const entry = (await playlist.text()).split(/\r?\n/).find((line) => line && !line.startsWith('#'));
      if (!entry) throw new Error('The replay playlist is empty.');
      const segment = new URL(entry, manifest);
      if (segment.origin !== manifest.origin || !segment.pathname.startsWith(base) || !segment.pathname.endsWith('.ts'))
        throw new Error('The replay segment is invalid.');
      for (let attempt = 0; attempt < 3; attempt++) {
        if (attempt) await new Promise((resolve) => setTimeout(resolve, 750));
        const response = await load(segment).catch(() => undefined);
        await response?.body?.cancel().catch(() => {});
        if (response?.ok) return;
        if (response && ![408, 429, 502, 503, 504].includes(response.status)) break;
      }
      throw new Error('The archive did not deliver its first video segment.');
    }

    function configureIndexedReplay(source) {
      if (source.container !== 'hls' || source.continuous || !source.indexed) return;
      const manifest = `/web/geeta-guide/api/replay/${source.ticket}/index.m3u8`;
      const setup = replaySetup = new AbortController();
      const applyBudget = (engine, url) => {
        if (setup.signal.aborted || !url) return;
        let active;
        try { active = new URL(url, location.origin); } catch { return; }
        if (active.origin !== location.origin || active.pathname !== manifest) return;
        const policy = engine?.config?.fragLoadPolicy;
        const limits = policy?.default;
        if (!Number.isFinite(limits?.maxTimeToFirstByteMs) || !Number.isFinite(limits?.maxLoadTimeMs)) return;
        const maxTimeToFirstByteMs = Math.max(limits.maxTimeToFirstByteMs, Math.min(15_500, limits.maxLoadTimeMs));
        const errorRetry = limits.errorRetry && { ...limits.errorRetry,
          retryDelayMs: Math.min(limits.errorRetry.retryDelayMs, 150) };
        const configured = { ...policy, default: { ...limits, maxTimeToFirstByteMs, errorRetry } };
        engine.config.fragLoadPolicy = configured;
        resetReplaySettings = () => {
          if (engine.config.fragLoadPolicy === configured) engine.config.fragLoadPolicy = policy;
        };
        if (traceReplay) console.info('Immerse replay fragment budget', limits.maxTimeToFirstByteMs, maxTimeToFirstByteMs, limits.maxLoadTimeMs);
        setup.abort();
      };
      const configure = event => {
        const engine = playbackManager.getCurrentPlayer?.()?._hlsPlayer ?? event?.target?._hlsPlayer;
        applyBudget(engine, engine?.url);
      };
      const descriptor = Object.getOwnPropertyDescriptor(window, 'Hls');
      if (!descriptor || descriptor.configurable && descriptor.writable && !descriptor.get && !descriptor.set) {
        let constructor = window.Hls;
        let detach;
        const read = () => constructor;
        const attach = (Hls) => {
          detach?.();
          detach = undefined;
          const prototype = Hls?.prototype;
          const load = prototype?.loadSource;
          if (typeof load !== 'function') return;
          function loadArchive(url, ...args) {
            applyBudget(this, url);
            return load.call(this, url, ...args);
          }
          prototype.loadSource = loadArchive;
          detach = () => { if (prototype.loadSource === loadArchive) prototype.loadSource = load; };
        };
        Object.defineProperty(window, 'Hls', { configurable: true, enumerable: descriptor?.enumerable ?? true,
          get: read, set(Hls) { constructor = Hls; attach(Hls); } });
        attach(constructor);
        setup.signal.addEventListener('abort', () => {
          detach?.();
          if (Object.getOwnPropertyDescriptor(window, 'Hls')?.get !== read) return;
          if (descriptor || constructor) Object.defineProperty(window, 'Hls', { configurable: true,
            enumerable: descriptor?.enumerable ?? true, writable: true, value: constructor });
          else delete window.Hls;
        }, { once: true });
      }
      document.addEventListener('playing', configure, { capture: true, signal: setup.signal });
      return configure;
    }

    async function fillLiveMedia(channels, verified) {
      const sources = channels.filter((channel) => itemId.test(channel.Id) && !channel.MediaStreams?.length &&
        !channel.MediaSources?.some((source) => source.MediaStreams?.length)).slice(0, 64);
      const tracks = new Map(await Promise.all(sources.map(async (channel) => {
        const info = await request(`Items/${channel.Id}/PlaybackInfo`).catch(() => ({}));
        const streams = (info.MediaSources ?? []).flatMap((source) => source.MediaStreams ?? [])
          .map(({ Type, Height, Width, Language, IsDefault, IsHearingImpaired, IsClosedCaption }) =>
            ({ Type, Height, Width, Language, IsDefault, IsHearingImpaired, IsClosedCaption }));
        return [channel.Id, streams];
      })));
      return channels.map((channel) => {
        const measurement = verified?.[channel.Id.toLowerCase()];
        const playbackTracks = tracks.get(channel.Id);
        return { ...channel, MediaStreams: playbackTracks?.length ? playbackTracks : channel.MediaStreams,
          VerifiedMedia: Array.isArray(measurement?.MediaStreams) ? measurement : undefined };
      });
    }

    async function catalogue() {
      const [live, [movies, episodes], guideData, verified] = await Promise.all([
        request('LiveTv/Channels', { Limit: 256, AddCurrentProgram: true, Fields: 'MediaStreams,MediaSources' }),
        curatedPilot ? curatedLibrary().catch(() => [{}, {}]) : Promise.all([library('Movie', 64), library('Episode', 96)]),
        guide('channels').catch(() => ({ stations: [] })),
        fetch('/immerse-pilot/live-media.json').then((response) => response.ok ? response.json() : {}).catch(() => ({})),
      ]);
      const channelsInPilot = (live.Items ?? []).filter(channel => !curatedPilot || !fixtureChannels.has(channel.Name));
      const channelIds = new Set(channelsInPilot.map(channel => channel.Id?.toLowerCase()));
      const countries = new Map((guideData.countries ?? []).map(({ id, name }) => [id, name]));
      const guideFeeds = (guideData.stations ?? []).flatMap((station) => (station.feeds ?? []).map((feed) => ({ ...feed,
        country: countries.get(station.country) ?? station.country, broadcaster: station.broadcaster,
        category: station.category, sports: station.sports })))
        .filter(feed => !curatedPilot || channelIds.has(feed.id?.toLowerCase()));
      searchChannels = channelsInPilot;
      searchFeeds = guideFeeds;
      const ids = guideFeeds.map(({ id }) => id).filter((id) => itemId.test(id));
      const now = Date.now();
      const [current, channels] = await Promise.all([
        listings(ids, now, now + 90 * 60_000).catch(() => []), fillLiveMedia(channelsInPilot, verified),
      ]);
      const native = (await onNow().catch(() => ({ Items: [] }))).Items ?? [];
      const liveProgrammes = [...current, ...native];
      airings.clear();
      for (const programme of liveProgrammes) {
        const channel = programme.ChannelId?.replaceAll('-', '').toLowerCase();
        if (itemId.test(channel) && Date.parse(programme.StartDate) <= now && now < Date.parse(programme.EndDate) && !airings.has(channel)) {
          airings.set(channel, programme);
        }
      }
      let catchup = [];
      if (typeof window.geetaGuideBridge?.playReplay === 'function' && ids.length) {
        const past = [];
        const feeds = ids.slice(0, 24);
        for (let index = 0; index < feeds.length; index += 4) {
          const history = await Promise.all(feeds.slice(index, index + 4)
            .map((id) => listings([id], now - 24 * 60 * 60_000, now).catch(() => [])));
          past.push(...history.flat());
        }
        const recent = past.filter((item) => itemId.test(item.Id) && Date.parse(item.EndDate) <= now)
          .sort((first, second) => Date.parse(second.EndDate) - Date.parse(first.EndDate)).slice(0, 16);
        const checked = await Promise.all(recent.map(async (item) => await canReplay(item.Id) ? { ...item, Replay: true } : undefined));
        catchup = checked.filter(Boolean);
      }
      return { live: channels, movies: movies.Items, episodes: episodes.Items, liveProgrammes, guideFeeds, catchup };
    }

    window.immerseGeetaPilot = Object.freeze({
      profile: () => currentClient().getCurrentUserId(),
      catalogue,
      async resumeItems() {
        const user = currentClient().getCurrentUserId();
        const result = await request('UserItems/Resume', { IncludeItemTypes: 'Movie,Episode', Limit: 48,
          Fields: 'Overview,MediaStreams,MediaSources,Genres', EnableUserData: true, EnableTotalRecordCount: false });
        return user === currentClient().getCurrentUserId() ? result.Items ?? [] : [];
      },
      async searchProgrammes(query, signal) {
        const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
        const [results, channels] = await Promise.all([
          guide('programme-search', { q: query.slice(0, 90), smart: '1', tz: timezone }, undefined, false, signal),
          searchChannels.length ? searchChannels : request('LiveTv/Channels', { Limit: 256 }).then(result =>
            (result.Items ?? []).filter(channel => !curatedPilot || !fixtureChannels.has(channel.Name))),
        ]);
        return { items: results.items ?? [], channels, feeds: searchFeeds };
      },
      player: () => playerChrome,
      async recordingAllowed() {
        const client = currentClient();
        const userId = client.getCurrentUserId();
        const account = await request('Users/Me');
        return userId === currentClient().getCurrentUserId() && userId === account.Id && Boolean(account.Policy?.EnableLiveTvManagement);
      },
      canReplay,
      async recordings() {
        const fields = { EnableUserData: true, Fields: 'Overview,MediaStreams,MediaSources' };
        const itemTypes = ['Movie', 'Episode', 'Video'];
        const result = await request('LiveTv/Recordings', { ...fields, Status: 'Completed', IsInProgress: false,
          IsLibraryItem: true }).catch(() => ({}));
        let items = (result.Items ?? []).filter((item) => itemTypes.includes(item.Type));
        nativeRecordings.clear();
        for (const item of items) if (itemId.test(item.Id)) nativeRecordings.set(item.Id, item.ProgramId);
        if (!items.length) {
          const folders = await request('LiveTv/Recordings/Folders');
          const libraries = await Promise.all((folders.Items ?? []).filter(({ Id, Type }) => itemId.test(Id) && Type === 'CollectionFolder')
            .map(({ Id }) => request('Items', { ...fields, ParentId: Id, Recursive: true, IncludeItemTypes: itemTypes.join(',') })));
          items = libraries.flatMap(({ Items }) => Items ?? []);
        }
        if (curatedPilot) items = items.filter(item => item.Name !== 'Pilot Recording Review');
        recordedItems.clear();
        for (const item of items) recordedItems.add(item.Id);
        return items;
      },
      async deleteRecording(id) {
        if (!itemId.test(id)) throw new Error('Recording is unavailable.');
        await window.immerseGeetaPilot.recordings();
        const matches = nativeRecordings.has(id) ? [id] : [...nativeRecordings].flatMap(([recording, programme]) => programme === id ? [recording] : []);
        if (matches.length !== 1) throw new Error('Recording could not be identified.');
        const client = currentClient();
        await client.ajax({ type: 'DELETE', url: client.getUrl('LiveTv/Recordings/' + matches[0]) });
        nativeRecordings.delete(matches[0]);
      },
      async record(programme, action, channel) {
        if (!['status', 'record', 'cancel', 'stop', 'discard'].includes(action) ||
            !(action === 'status' && itemId.test(channel) || itemId.test(programme) && channel === undefined)) {
          throw new Error('Recording is unavailable.');
        }
        if (!nativeDvr) {
          try {
            return await guide('record', undefined, channel ? { channel, action } : { programme, action });
          } catch (error) {
            if (error !== recordingRouteUnavailable || location.port !== '4175') throw error;
          }
          const { jellyfinDvr } = await import(new URL('jellyfin-dvr.js', location.origin + appUrl).href);
          nativeDvr ??= jellyfinDvr(request, (type, path, body) => {
            const client = currentClient();
            return client.ajax({ type, url: client.getUrl(path), ...(body && {
              contentType: 'application/json', data: JSON.stringify(body),
            }) });
          }, () => currentClient().getCurrentUserId(), window.sessionStorage);
        }
        return nativeDvr(programme, action, channel);
      },
      async preview(id, kind, slot, signal) {
        if (!itemId.test(id) || signal.aborted || phase !== 'idle') return;
        preview?.abort();
        const controller = new AbortController();
        preview = controller;
        signal.addEventListener('abort', () => controller.abort(), { once: true });
        const lifecycle = controller.signal;
        const reveal = (video) => {
          if (lifecycle.aborted) return;
          const paint = () => slot.toggleAttribute('data-preview-playing', !video.paused && !video.ended);
          for (const event of ['playing', 'pause', 'ended', 'error']) video.addEventListener(event, paint, { signal: lifecycle });
          lifecycle.addEventListener('abort', () => slot.removeAttribute('data-preview-playing'), { once: true });
          paint();
        };
        if (kind === 'live') {
          const airing = airings.get(id.toLowerCase());
          const bridge = window.geetaGuideBridge;
          if (airing && typeof bridge?.previewLive === 'function') await bridge.previewLive(id, slot, lifecycle, reveal, airing);
          return;
        }
        if (!['movies', 'series'].includes(kind)) return;
        const details = await guide('details', { kind: 'library', id }).catch(() => undefined);
        if (lifecycle.aborted || !/^https:\/\/[^/]+\/[^?#]+\.(?:mp4|webm)(?:[?#]|$)/i.test(details?.trailer ?? '')) return;
        const trailer = new URL(details.trailer);
        if (trailer.username || trailer.password) return;
        const video = slot.ownerDocument.createElement('video');
        video.playsInline = true;
        video.controls = true;
        video.referrerPolicy = 'no-referrer';
        video.src = trailer.href;
        slot.append(video);
        reveal(video);
        lifecycle.addEventListener('abort', () => {
          video.pause();
          video.removeAttribute('src');
          video.load();
          video.remove();
        }, { once: true });
        await video.play().catch(() => {
          if (lifecycle.aborted) return;
          video.muted = true;
          return video.play().catch(() => {});
        });
      },
      async schedule(channel) {
        if (!itemId.test(channel)) throw new Error('Invalid channel.');
        const start = new Date();
        start.setDate(start.getDate() - 3);
        start.setHours(0, 0, 0, 0);
        const end = new Date();
        end.setDate(end.getDate() + 4);
        const [guideProgrammes, nativeProgrammes] = await Promise.all([
          listings([channel], +start, +end).catch(() => []),
          request('LiveTv/Programs', { ChannelIds: channel, MinEndDate: start.toISOString(), MaxStartDate: end.toISOString(),
            Fields: 'Overview', Limit: 512, SortBy: 'StartDate', EnableTotalRecordCount: false }).then(data => data.Items ?? []).catch(() => []),
        ]);
        const airings = new Map();
        for (const programme of [...guideProgrammes, ...nativeProgrammes]) {
          if (!itemId.test(programme.Id) || programme.ChannelId?.replaceAll('-', '').toLowerCase() !== channel.toLowerCase()) continue;
          const start = Date.parse(programme.StartDate);
          const key = Number.isFinite(start) ? start : programme.Id;
          const earlier = airings.get(key);
          airings.set(key, { ...earlier, ...programme, Overview: programme.Overview || earlier?.Overview });
        }
        return [...airings.values()].sort((first, second) => Date.parse(first.StartDate) - Date.parse(second.StartDate));
      },
      async play(id, kind, resume, title, episode) {
        if (!itemId.test(id) || !['live', 'replay', 'movies', 'series'].includes(kind)) throw new Error('This title has no available playback source.');
        if (phase !== 'idle') return;
        const client = currentClient();
        const previousPreview = preview;
        preview = undefined;
        previousPreview?.abort();
        returnHash = location.hash;
        phase = 'opening';
        playerChrome = typeof playbackManager.getCurrentPlayer === 'function' ?
          controls(id, kind, title, episode) : undefined;
        try {
          if (previousPreview) await window.geetaGuideBridge?.abandonLivePreview?.(true);
          if (kind === 'live') {
            const channel = await client.getItem(client.getCurrentUserId(), id);
            if (channel.Type !== 'TvChannel') throw new Error('This channel has no live playback source.');
            showNativePlayer();
            await playbackManager.play({ items: [channel], fullscreen: true, enableRemotePlayers: false });
          } else if (kind === 'replay') {
            const bridge = window.geetaGuideBridge;
            if (typeof bridge?.playReplay !== 'function') throw new Error('The Geeta catch-up bridge is unavailable.');
            await replayRelease;
            const source = await guide('replay', undefined, { programme: id, rolling: bridge.rolling });
            if (/^[a-f0-9]{48}$/.test(source.ticket ?? '')) {
              stopReplay = () => guide('replay', undefined, { stop: source.ticket }, true).catch(() => {});
            }
            try {
              await prepareArchive(source, bridge.headers());
              const configure = configureIndexedReplay(source);
              showNativePlayer();
              await bridge.playReplay({ ...source, title });
              configure?.();
            } catch (error) {
              if (error?.archiveReleased) stopReplay = undefined;
              throw error;
            }
          } else {
            const item = await client.getItem(client.getCurrentUserId(), id);
            if (!['Movie', 'Episode'].includes(item.Type) && !(item.Type === 'Video' && recordedItems.has(id)))
              throw new Error('This title has no playable library item.');
            showNativePlayer();
            await playbackManager.play({ items: [item], startPositionTicks: resume ? item.UserData?.PlaybackPositionTicks || 0 : 0,
              fullscreen: true, enableRemotePlayers: false });
          }
          checkPlayerRoute();
        } catch (error) {
          restore();
          throw error;
        }
      },
      close() { frame?.remove(); frame = undefined; },
    });

    const open = () => {
      try { currentClient(); } catch { return; }
      if (frame || playingRoute() || /login|selectserver|connect/.test(location.hash)) return;
      frame = document.createElement('iframe');
      frame.title = 'Immerse pilot';
      frame.src = appUrl + (traceStartup && new URLSearchParams(location.search).get('immerseShell') === 'classic' ? '&shell=classic' : '');
      startup('app navigation');
      frame.allow = 'autoplay; fullscreen';
      Object.assign(frame.style, { position: 'fixed', inset: '0', width: '100%', height: '100%', zIndex: '9999', border: '0', background: '#09090b' });
      document.body.append(frame);
    };
    open();
    if (!frame) {
      const ready = setInterval(() => { open(); if (frame) clearInterval(ready); }, 200);
    }
  }

  let definition;
  Object.defineProperty(window, 'geetaGuideWebPlugin', {
    configurable: true,
    get: () => definition,
    set(factory) {
      startup('Jellyfin plugin discovered');
      definition = async (...args) => {
        startup('Jellyfin plugin requested');
        const Plugin = await factory(...args);
        return class extends Plugin {
          constructor(dependencies) { super(dependencies); connect(dependencies); }
        };
      };
    },
  });
})();
