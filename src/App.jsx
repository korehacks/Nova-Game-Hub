import { useEffect, useMemo, useRef, useState } from 'react';
import { DEMO_LIBRARY } from './data.js';
import navigationSound from './assets/ps5ish/audio/navigation.wav';
import activationSound from './assets/ps5ish/audio/activation.wav';

const hasApi = typeof window !== 'undefined' && Boolean(window.api);

const headerUrl = (appid) => `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/header.jpg`;
const heroUrl = (appid) => `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/library_hero.jpg`;
const portraitUrl = (appid) => `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/library_600x900_2x.jpg`;
const capsuleUrl = (appid) => `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/capsule_231x87.jpg`;
const logoUrl = (appid) => `https://cdn.akamai.steamstatic.com/steam/apps/${appid}/logo.png`;

function formatClock() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

function accentFor(appid) {
  const palette = ['#4f8cff', '#e879f9', '#f59e0b', '#34d399', '#f87171', '#22d3ee'];
  return palette[Number(appid || 0) % palette.length];
}

function formatPrice(cents, currency, formatted) {
  if (formatted) return formatted;
  if (cents == null) return 'See price';
  if (Number(cents) === 0) return 'Free';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || 'USD',
      maximumFractionDigits: 2,
    }).format(Number(cents) / 100);
  } catch {
    return `$${(Number(cents) / 100).toFixed(2)}`;
  }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(value >= 10 * 1024 ** 3 ? 1 : 2)} GB`;
  if (value >= 1024 ** 2) return `${Math.round(value / 1024 ** 2)} MB`;
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return '0 MB';
}

// Steam's store "about" copy is HTML. Keep only safe formatting and images
// from Steam's own CDNs; strip scripts, frames, styles, media and handlers.
function cleanSteamHtml(html) {
  if (!html) return '';
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<svg[\s\S]*?<\/svg>/gi, '')
    .replace(/<(object|embed|video|audio)[\s\S]*?<\/\1>/gi, '')
    .replace(/ on[a-z]+="[^"]*"/gi, '')
    .replace(/ on[a-z]+='[^']*'/gi, '')
    .replace(/<a\b[^>]*>/gi, '')
    .replace(/<\/a>/gi, '')
    .replace(
      /<img\b[^>]*src="(https:\/\/[^"]*(?:steamstatic|steamcdn|steamcommunity)[^"]*)"[^>]*>/gi,
      '<img src="$1" loading="lazy" alt="" />',
    )
    .replace(/<img\b(?![^>]*src="https:\/\/[^"]*(?:steamstatic|steamcdn|steamcommunity))[^>]*>/gi, '');
}

function useSfx() {
  const samplesRef = useRef({});
  const lastMoveRef = useRef(0);
  const [soundOn, setSoundOn] = useState(() => {
    try {
      return localStorage.getItem('nova-sound') !== 'off';
    } catch {
      return true;
    }
  });
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

  /* PS5ish theme samples (MIT, David Griggs). Preload once and clone for
     overlapping hits so rapid D-pad movement never cuts itself off. */
  useEffect(() => {
    const navigation = new Audio(navigationSound);
    navigation.preload = 'auto';
    const activation = new Audio(activationSound);
    activation.preload = 'auto';
    samplesRef.current = { navigation, activation };
    return () => {
      navigation.pause();
      activation.pause();
      samplesRef.current = {};
    };
  }, []);

  const playSound = (name) => {
    if (!soundRef.current) return;
    if (name === 'move') {
      const now = performance.now();
      if (now - lastMoveRef.current < 34) return;
      lastMoveRef.current = now;
    }
    const { navigation, activation } = samplesRef.current;
    const sample = name === 'move' || name === 'back' || name === 'tab' ? navigation : activation;
    if (!sample) return;
    try {
      const node = sample.cloneNode(true);
      if (name === 'move') {
        node.volume = 0.26;
      } else if (name === 'back') {
        node.volume = 0.34;
        node.playbackRate = 0.8;
      } else if (name === 'tab') {
        node.volume = 0.3;
        node.playbackRate = 1.12;
      } else if (name === 'boot') {
        node.volume = 0.55;
        node.playbackRate = 0.82;
      } else if (name === 'install') {
        node.volume = 0.52;
      } else {
        node.volume = 0.44;
      }
      const played = node.play();
      if (played?.catch) played.catch(() => {});
    } catch {
      // Audio is optional.
    }
  };

  const toggleSound = () => {
    const next = !soundRef.current;
    soundRef.current = next;
    setSoundOn(next);
    try {
      localStorage.setItem('nova-sound', next ? 'on' : 'off');
    } catch {
      // Ignore storage failures.
    }
    if (next) setTimeout(() => playSound('select'), 0);
  };

  return { soundOn, playSound, toggleSound };
}

function SmartImage({ sources, alt = '', className = '', fallback = null }) {
  const validSources = sources.filter(Boolean);
  const sourceKey = validSources.join('|');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    setIndex(0);
  }, [sourceKey]);

  if (index >= validSources.length) return fallback;

  return (
    <img
      src={validSources[index]}
      alt={alt}
      className={className}
      loading="lazy"
      draggable="false"
      onError={() => setIndex((current) => current + 1)}
    />
  );
}

function FallbackArt({ game, className = '' }) {
  const initials = (game?.name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase();

  return (
    <div className={`fallback-art ${className}`} style={{ '--accent': accentFor(game?.appid) }}>
      <span>{initials}</span>
    </div>
  );
}

function GameLogo({ game }) {
  return (
    <SmartImage
      sources={[logoUrl(game.appid)]}
      alt={game.name}
      className="game-logo"
      fallback={<h1 className="game-title">{game.name}</h1>}
    />
  );
}

function Particles() {
  const dots = useMemo(
    () => Array.from({ length: 26 }, (_, index) => ({
      left: `${(index * 37 + 7) % 100}%`,
      top: `${(index * 53 + 11) % 100}%`,
      width: `${1 + (index % 3)}px`,
      height: `${1 + (index % 3)}px`,
      animationDelay: `${(index * 0.41) % 7}s`,
      animationDuration: `${7 + (index % 6)}s`,
      opacity: 0.16 + (index % 4) * 0.08,
    })),
    [],
  );

  return (
    <div className="particles" aria-hidden="true">
      {dots.map((dot, index) => <span key={index} style={dot} />)}
    </div>
  );
}

const SearchIcon = () => (
  <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" strokeWidth="2">
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.6-3.6" />
  </svg>
);

const ExpandIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M8 3H3v5M16 3h5v5M8 21H3v-5M16 21h5v-5" />
  </svg>
);

const PowerIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 2v9" />
    <path d="M6.4 5.6a8 8 0 1 0 11.2 0" />
  </svg>
);

const VolumeIcon = ({ on }) => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M4 9v6h4l5 4V5L8 9H4Z" />
    {on ? <path d="M16 8a5 5 0 0 1 0 8M18.5 5.5a8.5 8.5 0 0 1 0 13" /> : <path d="m17 9 4 6M21 9l-4 6" />}
  </svg>
);

const GamepadIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
    <path d="M7 8h10a4 4 0 0 1 3.9 4.9l-.7 3.2a2.4 2.4 0 0 1-4.2 1.1L14.6 15H9.4l-1.4 2.2a2.4 2.4 0 0 1-4.2-1.1l-.7-3.2A4 4 0 0 1 7 8Z" />
    <path d="M8 11v3M6.5 12.5h3" />
    <circle cx="16" cy="11.5" r=".6" />
    <circle cx="18" cy="13.5" r=".6" />
  </svg>
);

const KeyboardIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8">
    <rect x="2.5" y="6" width="19" height="12" rx="2.4" />
    <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M6.5 13.5h.01M10 13.5h.01M13.5 13.5h.01M17 13.5h.01M8 16.5h8" />
  </svg>
);

const SteamIcon = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7">
    <circle cx="12" cy="12" r="9" />
    <circle cx="15.2" cy="8.8" r="2.1" />
    <path d="M3.6 14.2l5-2.1 2.3 3.1 3.9-1" />
  </svg>
);

const EditIcon = () => (
  <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.9">
    <path d="M4 20h4L20 8l-4-4L4 16v4Z" />
    <path d="M14 6l4 4" />
  </svg>
);

function Topbar({
  view,
  onNavigate,
  clock,
  onSearch,
  onFullscreen,
  onClose,
  soundOn,
  onToggleSound,
  controllerConnected,
  downloadCount,
  profile,
  onLaunchSteam,
}) {
  const tabs = [
    ['home', 'Home'],
    ['library', 'Library'],
    ['downloads', 'Downloads'],
  ];

  return (
    <header className="topbar">
      <nav className="console-tabs" aria-label="Main navigation">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            className={view === id ? 'active' : ''}
            onClick={() => onNavigate(id)}
          >
            {label}
            {id === 'downloads' && downloadCount > 0 && <span className="tab-badge">{downloadCount}</span>}
          </button>
        ))}
      </nav>

      <div className="topbar-right">
        <button className="icon-btn" onClick={onSearch} aria-label="Search Steam">
          <SearchIcon />
        </button>
        <span className={`controller-state ${controllerConnected ? 'on' : ''}`} title={controllerConnected ? 'Controller connected' : 'Controller not detected'}>
          <GamepadIcon />
        </span>
        <button className="icon-btn" onClick={onToggleSound} aria-label={soundOn ? 'Mute UI sounds' : 'Enable UI sounds'}>
          <VolumeIcon on={soundOn} />
        </button>
        <span className="clock">{clock}</span>
        <button className="icon-btn" onClick={onLaunchSteam} aria-label="Launch Steam" title="Launch Steam">
          <SteamIcon />
        </button>
        <button className="icon-btn" onClick={onFullscreen} aria-label="Toggle fullscreen">
          <ExpandIcon />
        </button>
        <button className="icon-btn" onClick={onClose} aria-label="Close">
          <PowerIcon />
        </button>
        <button className="avatar" onClick={onLaunchSteam} title={profile?.personaName ? `${profile.personaName} · Steam profile` : 'Steam profile'}>
          {profile?.avatar ? (
            <img src={profile.avatar} alt="" />
          ) : (
            <span>{(profile?.personaName || 'N').slice(0, 1).toUpperCase()}</span>
          )}
        </button>
      </div>
    </header>
  );
}

function RecentStrip({ games, selectedId, onSelect, onLibrary }) {
  const selectedRef = useRef(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [selectedId]);

  if (!games.length) return null;

  return (
    <div className="recent-strip" aria-label="Installed games">
      {games.map((game) => (
        <button
          key={game.appid}
          ref={game.appid === selectedId ? selectedRef : null}
          data-appid={game.appid}
          className={`recent-tile ${game.appid === selectedId ? 'selected' : ''}`}
          onClick={() => onSelect(game)}
          onFocus={() => onSelect(game)}
          title={game.name}
        >
          <SmartImage
            sources={[game.headerImage, game.capsuleImage, headerUrl(game.appid), portraitUrl(game.appid)]}
            alt=""
            fallback={<FallbackArt game={game} />}
          />
          <span className="recent-dot" />
        </button>
      ))}
      <button className="recent-tile recent-tile--action" onClick={onLibrary} title="Open library">
        <span>▦</span>
      </button>
    </div>
  );
}

function HomeScreen({ game, onPrimary, onBrowse, onEditExe, exeInfo }) {
  if (!game) {
    return (
      <main className="home-screen">
        <div className="hero-lockup">
          <span className="eyebrow">Nova Game Hub</span>
          <h1 className="game-title">No games installed</h1>
          <p className="hero-genres">Open the Store below, pick something, and it will show up here.</p>
          <div className="hero-actions">
            <button className="pill pill--play" onClick={onBrowse}>Browse Store</button>
          </div>
        </div>
      </main>
    );
  }

  const genres = game.genres?.length ? game.genres.join('  •  ') : 'Installed on this PC';
  const progress = Math.round((game.progress || 0) * 100);
  const exeName = exeInfo?.exe ? exeInfo.exe.split(/[\\/]/).pop() : null;

  return (
    <main className="home-screen">
      <div className="hero-lockup">
        <GameLogo game={game} />
        <p className="hero-genres">{genres}</p>
        <div className="hero-actions">
          <button className="pill pill--play" onClick={() => onPrimary(game)}>
            <span>▶</span>
            {game.downloading ? 'View download' : 'Play Game'}
          </button>
          <button className="pill pill--round" onClick={() => onBrowse(game)} aria-label="Open Store page">
            …
          </button>
        </div>
      </div>

      <aside className="info-card">
        <div className={`info-card__status ${game.downloading ? 'busy' : ''}`}>
          <span className={`status-led ${game.downloading ? '' : 'on'}`} />
          {game.downloading ? `Downloading ${progress}%` : 'Installed'}
        </div>
        <div className="info-card__row">
          <span>Genres</span>
          <b>{game.genres?.slice(0, 2).join(', ') || 'Steam'}</b>
        </div>
        <div className="info-card__row">
          <span>Installed in</span>
          <b>{game.libraryFolder ? game.libraryFolder.split(/[\\/]/).pop() : 'Steam'}</b>
        </div>
        <div className="info-card__row">
          <span>Released</span>
          <b>{game.releaseDate || '—'}</b>
        </div>
        {game.developers?.length > 0 && (
          <div className="info-card__row">
            <span>Developer</span>
            <b>{game.developers[0]}</b>
          </div>
        )}
        <div className="info-card__row info-card__exe">
          <span>Executable</span>
          <b title={exeInfo?.exe || 'Detected automatically'}>{exeName || 'Auto-detect'}</b>
          <button
            type="button"
            className="info-card__edit"
            onClick={() => onEditExe(game)}
            aria-label="Change the game executable"
            title="Change the game executable"
          >
            <EditIcon />
          </button>
        </div>
      </aside>
    </main>
  );
}

function GameTile({ game, selected, onSelect }) {
  return (
    <article className={`game-tile ${selected ? 'selected' : ''}`} data-appid={game.appid}>
      <button className="game-tile__art" onClick={() => onSelect(game)} aria-label={game.name}>
        <SmartImage
          sources={[portraitUrl(game.appid), game.capsuleImage, game.headerImage, headerUrl(game.appid), capsuleUrl(game.appid)]}
          alt=""
          fallback={<FallbackArt game={game} />}
        />
        <span className={`tile-status ${game.downloading ? 'busy' : 'on'}`}>
          {game.downloading ? `Downloading ${Math.round((game.progress || 0) * 100)}%` : 'Installed'}
        </span>
        {game.downloading && (
          <span className="tile-progress" aria-hidden="true">
            <i style={{ width: `${Math.round((game.progress || 0) * 100)}%` }} />
          </span>
        )}
        <span className="game-tile__action" aria-hidden="true">▶</span>
      </button>
      <div className="game-tile__footer">
        <span className="game-tile__title" title={game.name}>{game.name}</span>
      </div>
    </article>
  );
}

function LibraryScreen({ games, query, setQuery, selectedId, onSelect, searchRef, profile, onKeyboard }) {
  const filtered = useMemo(
    () => games.filter((game) => game.name.toLowerCase().includes(query.toLowerCase())),
    [games, query],
  );

  return (
    <div className="screen-scroll">
      <div className="screen-inner">
        <header className="screen-header">
          <div>
            <span className="eyebrow">Installed on this PC</span>
            <h1>Library</h1>
            <p>{games.length} {games.length === 1 ? 'game' : 'games'} downloaded</p>
          </div>
          <div className="library-controls">
            <div className="library-search">
              <input
                ref={searchRef}
                className="console-search"
                data-osk="library"
                placeholder="Filter installed games"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <button
                type="button"
                className="search-keyboard"
                onClick={onKeyboard}
                aria-label="Open on-screen keyboard"
                title="On-screen keyboard"
              >
                <KeyboardIcon />
              </button>
            </div>
          </div>
        </header>

        {!profile.found && <div className="console-notice">Steam was not detected — showing demo games.</div>}

        <div className="library-grid">
          {filtered.map((game) => (
            <GameTile
              key={game.appid}
              game={game}
              selected={game.appid === selectedId}
              onSelect={onSelect}
            />
          ))}
        </div>
        {!filtered.length && (
          <p className="console-empty">
            {games.length ? 'No installed games match that filter.' : 'Nothing installed yet. Open the Store to grab a game.'}
          </p>
        )}
      </div>
    </div>
  );
}

function PriceTag({ item, className = '' }) {
  const free = item.price === 0 || item.isFree;
  const label = free ? 'Free' : formatPrice(item.price, item.currency, item.priceFormatted);
  const discounted = item.discount > 0 && !free;

  return (
    <span className={`price-tag ${discounted ? 'price-tag--sale' : ''} ${className}`}>
      {discounted && (
        <s className="price-tag__old">{formatPrice(item.originalPrice, item.currency)}</s>
      )}
      <span>{label}</span>
      {discounted && <b className="price-tag__off">-{item.discount}%</b>}
    </span>
  );
}

function StoreCard({ item, ownedGame, onOpen }) {
  const installed = Boolean(ownedGame?.installed);
  const downloading = Boolean(ownedGame?.downloading);

  return (
    <button className="store-card" data-appid={item.appid} onClick={() => onOpen(item.appid)}>
      <span className="store-card__art">
        <SmartImage
          sources={[item.headerImage, item.capsuleImage, item.tinyImage, headerUrl(item.appid)]}
          alt=""
          fallback={<FallbackArt game={item} />}
        />
        <PriceTag item={item} className="store-card__price" />
        {ownedGame && (
          <span className={`tile-status ${installed ? 'on' : downloading ? 'busy' : ''}`}>
            {installed ? 'Installed' : downloading ? `${Math.round((ownedGame.progress || 0) * 100)}%` : 'In library'}
          </span>
        )}
      </span>
      <span className="store-card__name" title={item.name}>{item.name}</span>
    </button>
  );
}

function StoreRail({ title, subtitle, items, ownedById, onOpen }) {
  if (!items?.length) return null;
  return (
    <section className="rail">
      <div className="rail__header">
        <div>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <span>{items.length} titles</span>
      </div>
      <div className="rail__row">
        {items.map((item) => (
          <StoreCard
            key={item.appid}
            item={item}
            ownedGame={ownedById.get(item.appid)}
            onOpen={onOpen}
          />
        ))}
      </div>
    </section>
  );
}

function HomeStore({
  featured,
  featuredLoading,
  featuredError,
  query,
  setQuery,
  results,
  searching,
  onSearch,
  onOpen,
  ownedById,
  onRetry,
  profile,
  onKeyboard,
}) {
  const banner = featured?.specials?.[0] || featured?.topSellers?.[0] || null;

  return (
    <section className="home-store" id="home-store">
      <div className="screen-inner">
        <header className="screen-header store-header">
          <div>
            <span className="eyebrow">Steam Store · In-app</span>
            <h1>Store</h1>
            <p>Search every Steam game, read about it, and download it in the background without leaving Nova.</p>
          </div>
          <div className="store-search">
            <input
              className="console-search store-search-input"
              data-osk="store"
              placeholder="Search all of Steam"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') onSearch(query);
              }}
            />
            <button
              type="button"
              className="search-keyboard"
              onClick={onKeyboard}
              aria-label="Open on-screen keyboard"
              title="On-screen keyboard"
            >
              <KeyboardIcon />
            </button>
            <button className="store-search__button" onClick={() => onSearch(query)}>Search</button>
          </div>
        </header>

        {!profile.found && <div className="console-notice">Steam was not detected — browsing the public store still works.</div>}

        {searching && (
          <div className="store-loading">
            <span className="boot-spinner" />
            Searching Steam…
          </div>
        )}

        {results ? (
          <section className="store-results">
            <div className="rail__header">
              <div>
                <h2>Results</h2>
                <p>
                  {results.error
                    ? 'Steam search is unavailable right now.'
                    : `${results.total || results.items.length} matches for “${query.trim()}”`}
                </p>
              </div>
              <span>{results.items.length} shown</span>
            </div>
            {results.error ? (
              <div className="console-notice">{results.error}</div>
            ) : results.items.length ? (
              <div className="store-grid">
                {results.items.map((item) => (
                  <StoreCard
                    key={item.appid}
                    item={item}
                    ownedGame={ownedById.get(item.appid)}
                    onOpen={onOpen}
                  />
                ))}
              </div>
            ) : (
              <p className="console-empty">No Steam games matched that search.</p>
            )}
          </section>
        ) : featuredLoading ? (
          <div className="store-loading">
            <span className="boot-spinner" />
            Loading the Steam Store…
          </div>
        ) : featuredError ? (
          <div className="console-notice store-retry">
            <span>{featuredError}</span>
            <button onClick={onRetry}>Retry</button>
          </div>
        ) : (
          <>
            {banner && (
              <button className="store-feature" data-appid={banner.appid} onClick={() => onOpen(banner.appid)}>
                <SmartImage
                  sources={[heroUrl(banner.appid), banner.headerImage, headerUrl(banner.appid)]}
                  alt=""
                  className="store-feature__image"
                  fallback={<FallbackArt game={banner} />}
                />
                <span className="store-feature__scrim" />
                <span className="store-feature__content">
                  <span className="eyebrow">Featured on Steam</span>
                  <strong className="store-feature__title">{banner.name}</strong>
                  <PriceTag item={banner} className="store-feature__price" />
                  <span className="store-feature__cta">View details</span>
                </span>
              </button>
            )}

            <StoreRail
              title="Specials"
              subtitle="Current Steam deals"
              items={featured?.specials}
              ownedById={ownedById}
              onOpen={onOpen}
            />
            <StoreRail
              title="Top sellers"
              subtitle="Popular on Steam right now"
              items={featured?.topSellers}
              ownedById={ownedById}
              onOpen={onOpen}
            />
            <StoreRail
              title="New releases"
              subtitle="Fresh on the store"
              items={featured?.newReleases}
              ownedById={ownedById}
              onOpen={onOpen}
            />
            <StoreRail
              title="Coming soon"
              subtitle="Wishlist these on Steam"
              items={featured?.comingSoon}
              ownedById={ownedById}
              onOpen={onOpen}
            />
          </>
        )}
      </div>
    </section>
  );
}

function StoreDetail({ app, ownedGame, loading, onClose, onBuy, onInstall, onPlay, onWeb, onDownloads }) {
  const appid = app?.appid;
  const installed = Boolean(ownedGame?.installed);
  const downloading = Boolean(ownedGame?.downloading);
  const owned = Boolean(ownedGame);
  const free = Boolean(app?.isFree) || app?.price === 0;
  const scrollRef = useRef(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [appid]);

  return (
    <div className="store-detail" role="dialog" aria-modal="true" aria-label={app?.name || 'Game details'}>
      <div className="store-detail__bg">
        <SmartImage
          sources={[app?.background, app?.heroImage, appid && heroUrl(appid), appid && headerUrl(appid)]}
          alt=""
          fallback={<FallbackArt game={app} />}
        />
      </div>
      <div className="store-detail__scrim" />

      <button className="store-close" onClick={onClose} aria-label="Close details">✕</button>

      <div className="store-detail__scroll" ref={scrollRef}>
        <div className="store-detail__inner">
          {loading || !app ? (
            <div className="store-detail__loading">
              <span className="boot-spinner" />
              Loading game details…
            </div>
          ) : app.error ? (
            <div className="store-detail__loading">
              <h2>Couldn’t load this page</h2>
              <p>{app.error}</p>
              <button className="pill pill--play" onClick={onWeb}>Open on Steam</button>
            </div>
          ) : (
            <>
              <div className="store-detail__head">
                <GameLogo game={app} />
                <p className="hero-genres">
                  {(app.genres?.length ? app.genres.join('  •  ') : app.type || 'Steam game')}
                  {app.releaseDate ? `   •   ${app.releaseDate}` : ''}
                </p>

                <div className="store-detail__buyrow">
                  {downloading ? (
                    <button className="pill pill--play" onClick={onDownloads}>
                      <span>↓</span> Downloading {Math.round((ownedGame.progress || 0) * 100)}%
                    </button>
                  ) : installed ? (
                    <button className="pill pill--play" onClick={() => onPlay({ appid: app.appid, name: app.name })}>
                      <span>▶</span> Play Game
                    </button>
                  ) : owned || free ? (
                    <button className="pill pill--play" onClick={() => onInstall(ownedGame || { appid: app.appid, name: app.name })}>
                      <span>↓</span> Install
                    </button>
                  ) : (
                    <button className="pill pill--buy" onClick={() => onBuy(app)}>
                      Buy on Steam · {formatPrice(app.price, app.currency, app.priceFormatted)}
                    </button>
                  )}
                  <button className="pill pill--ghost" onClick={onWeb}>Steam page</button>
                  {!owned && !free && app.discount > 0 && (
                    <PriceTag item={app} className="store-detail__price" />
                  )}
                </div>
              </div>

              <div className="store-detail__body">
                <div className="store-detail__main">
                  <section className="about">
                    <h2>About this game</h2>
                    <div
                      className="about__html"
                      dangerouslySetInnerHTML={{ __html: cleanSteamHtml(app.about || app.description) }}
                    />
                  </section>

                  {app.screenshots?.length > 0 && (
                    <section className="screens">
                      <h2>Screenshots</h2>
                      <div className="screens__grid">
                        {app.screenshots.map((shot, index) => (
                          <SmartImage
                            key={shot.thumb || index}
                            sources={[shot.full, shot.thumb]}
                            alt=""
                            className="screens__shot"
                          />
                        ))}
                      </div>
                    </section>
                  )}
                </div>

                <aside className="store-detail__side">
                  <div className="info-card info-card--detail">
                    <div className="info-card__row">
                      <span>Status</span>
                      <b>{installed ? 'Installed' : owned ? 'In library' : app.comingSoon ? 'Coming soon' : free ? 'Free to play' : 'Not owned'}</b>
                    </div>
                    <div className="info-card__row">
                      <span>Developer</span>
                      <b>{app.developers?.join(', ') || '—'}</b>
                    </div>
                    <div className="info-card__row">
                      <span>Publisher</span>
                      <b>{app.publishers?.join(', ') || '—'}</b>
                    </div>
                    <div className="info-card__row">
                      <span>Release</span>
                      <b>{app.releaseDate || '—'}</b>
                    </div>
                    {app.metacritic && (
                      <div className="info-card__row">
                        <span>Metacritic</span>
                        <b>{app.metacritic}</b>
                      </div>
                    )}
                    {app.recommendations > 0 && (
                      <div className="info-card__row">
                        <span>Reviews</span>
                        <b>{Number(app.recommendations).toLocaleString()}</b>
                      </div>
                    )}
                    {app.categories?.length > 0 && (
                      <div className="info-card__row">
                        <span>Features</span>
                        <b>{app.categories.slice(0, 3).join(', ')}</b>
                      </div>
                    )}
                  </div>
                </aside>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DownloadRow({ state, game }) {
  const percent = Math.max(0, Math.min(100, Math.round((state.progress || 0) * 100)));
  const indeterminate = state.bytesToDownload === 0;

  return (
    <article className="download-card">
      <SmartImage
        sources={[game?.headerImage, headerUrl(state.appid), game?.capsuleImage, portraitUrl(state.appid)]}
        alt=""
        className="download-card__art"
        fallback={<FallbackArt game={game || state} />}
      />
      <div className="download-card__info">
        <div className="download-card__top">
          <b>{game?.name || state.name}</b>
          <span>{indeterminate ? 'Starting…' : `${percent}%`}</span>
        </div>
        <div className={`progress ${indeterminate ? 'progress--indeterminate' : ''}`}>
          <span style={indeterminate ? undefined : { width: `${percent}%` }} />
        </div>
        <div className="download-card__meta">
          {formatBytes(state.bytesDownloaded)} of {formatBytes(state.bytesToDownload)}
          <span> • </span>
          {state.updating ? 'Updating in the background' : 'Downloading in the background'}
        </div>
      </div>
    </article>
  );
}

function ReadyCard({ game, onInstall }) {
  return (
    <button className="ready-card" data-appid={game.appid} onClick={() => onInstall(game)}>
      <span className="ready-card__art">
        <SmartImage
          sources={[portraitUrl(game.appid), game.capsuleImage, headerUrl(game.appid)]}
          alt=""
          fallback={<FallbackArt game={game} />}
        />
        <span className="ready-card__overlay">↓ Install</span>
      </span>
      <span className="ready-card__name" title={game.name}>{game.name}</span>
    </button>
  );
}

function DownloadsScreen({ downloads, waiting, readyGames, library, onInstall, profile }) {
  return (
    <div className="screen-scroll">
      <div className="screen-inner">
        <header className="screen-header">
          <div>
            <span className="eyebrow">Download manager</span>
            <h1>Downloads</h1>
            <p>
              {downloads.length || waiting.length
                ? `${downloads.length + waiting.length} active · background transfer, live progress`
                : 'Nothing transferring right now'}
            </p>
          </div>
        </header>

        {!profile.found && <div className="console-notice">Steam was not detected — installs need Steam installed and signed in.</div>}

        {downloads.length > 0 && (
          <section className="downloads-active">
            {downloads.map((state) => (
              <DownloadRow
                key={state.appid}
                state={state}
                game={library.find((game) => game.appid === state.appid)}
              />
            ))}
          </section>
        )}

        {waiting.length > 0 && (
          <section className="downloads-active">
            {waiting.map((item) => (
              <article className="download-card download-card--waiting" key={item.appid}>
                <div className="download-card__info">
                  <div className="download-card__top">
                    <b>{item.name}</b>
                    <span className="boot-spinner" />
                  </div>
                  <div className="download-card__meta">Queued — Nova is starting the background download…</div>
                </div>
              </article>
            ))}
          </section>
        )}

        {!downloads.length && !waiting.length && (
          <p className="console-empty">No active downloads. Start an install from the Store or below.</p>
        )}

        <section className="rail ready-rail">
          <div className="rail__header">
            <div>
              <h2>Ready to install</h2>
              <p>Games in your Steam library that aren’t on this PC yet</p>
            </div>
            <span>{readyGames.length} titles</span>
          </div>
          {readyGames.length ? (
            <div className="ready-grid">
              {readyGames.map((game) => (
                <ReadyCard key={game.appid} game={game} onInstall={onInstall} />
              ))}
            </div>
          ) : (
            <p className="console-empty">Everything in your library is already installed.</p>
          )}
        </section>
      </div>
    </div>
  );
}

function HintBar({ view, controllerConnected, detailOpen, keyboardOpen }) {
  const keyboard = keyboardOpen
    ? [['Arrows', 'Move'], ['Enter', 'Type'], ['Esc', 'Close']]
    : detailOpen
      ? [['Esc', 'Back'], ['Enter', 'Select'], ['↑ ↓', 'Scroll']]
      : view === 'home'
        ? [['◀ ▶', 'Select'], ['Enter', 'Play'], ['S', 'Store'], ['L', 'Library'], ['D', 'Downloads'], ['F11', 'Fullscreen']]
        : view === 'library'
          ? [['Esc', 'Back'], ['Enter', 'Open'], ['S', 'Store'], ['D', 'Downloads'], ['F11', 'Fullscreen']]
          : [['Esc', 'Back'], ['Enter', 'Install'], ['S', 'Store'], ['F11', 'Fullscreen']];

  const gamepad = keyboardOpen
    ? [['D-Pad', 'Move'], ['✕', 'Type'], ['○', 'Close']]
    : detailOpen
      ? [['✕', 'Select'], ['○', 'Back'], ['D-Pad', 'Navigate']]
      : [
          ['D-Pad / Stick', 'Navigate'],
          ['✕', 'Select'],
          ['○', 'Back'],
          ['□', 'Install'],
          ['L1 / R1', 'Tabs'],
        ];

  const hints = controllerConnected ? gamepad : keyboard;

  return (
    <footer className="hintbar">
      {hints.map(([key, label]) => (
        <span key={key}><b>{key}</b>{label}</span>
      ))}
    </footer>
  );
}

function BootScreen() {
  return (
    <div className="boot-screen">
      <div className="boot-mark">N</div>
      <h1>NOVA</h1>
      <div className="boot-spinner" />
      <p>Scanning your installed Steam games…</p>
    </div>
  );
}

const OSK_LETTERS = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'],
  ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l'],
  ['z', 'x', 'c', 'v', 'b', 'n', 'm'],
];

const OSK_SYMBOLS = [
  ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')'],
  ['-', '_', '=', '+', '[', ']', '{', '}', '\\', '|'],
  [';', ':', "'", '"', ',', '.', '<', '>', '/', '?'],
  ['~', '`', '€', '£', '¥', '©', '®', '™', '°', '•'],
];

function OnScreenKeyboard({
  target,
  value,
  shift,
  symbols,
  onKey,
  onBackspace,
  onClear,
  onToggleShift,
  onToggleSymbols,
  onClose,
  onDone,
}) {
  const rows = symbols ? OSK_SYMBOLS : OSK_LETTERS;
  const title = target === 'store' ? 'Search all of Steam' : 'Filter your library';
  const placeholder = target === 'store' ? 'Type a game name' : 'Type a filter';

  return (
    <div className="osk" role="dialog" aria-modal="true" aria-label="On-screen keyboard">
      <div className="osk__panel">
        <div className="osk__header">
          <div>
            <span className="eyebrow">On-screen keyboard</span>
            <h2>{title}</h2>
          </div>
          <button className="osk__close" onClick={onClose} aria-label="Close keyboard">✕</button>
        </div>

        <div className={`osk__preview ${value ? '' : 'empty'}`} aria-live="polite">
          <span>{value || placeholder}</span>
          <i className="osk__caret" aria-hidden="true" />
        </div>

        <div className="osk__rows">
          {rows.map((row, rowIndex) => (
            <div className="osk__row" key={rowIndex}>
              {row.map((key) => {
                const char = shift && /^[a-z]$/.test(key) ? key.toUpperCase() : key;
                return (
                  <button key={key} className="osk-key" onClick={() => onKey(char)} aria-label={char}>
                    {char}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="osk__row">
            <button
              className={`osk-key osk-key--wide ${shift ? 'active' : ''}`}
              onClick={onToggleShift}
              aria-label="Toggle uppercase"
            >
              ⇧
            </button>
            <button
              className={`osk-key osk-key--wide ${symbols ? 'active' : ''}`}
              onClick={onToggleSymbols}
              aria-label="Toggle numbers and symbols"
            >
              {symbols ? 'ABC' : '123'}
            </button>
            <button className="osk-key osk-key--space" onClick={() => onKey(' ')} aria-label="Space">space</button>
            <button className="osk-key osk-key--wide" onClick={onBackspace} aria-label="Backspace">⌫</button>
          </div>
        </div>

        <div className="osk__actions">
          <button className="osk__action" onClick={onClear}>Clear</button>
          <button className="osk__action osk__action--primary" onClick={onDone}>Done</button>
        </div>

        <p className="osk__hint">D-Pad / arrows to move · Cross / Enter to type · Circle / Esc to close</p>
      </div>
    </div>
  );
}

export default function App() {
  const [view, setView] = useState('home');
  const [profile, setProfile] = useState({ found: false, path: null, library: [] });
  const [query, setQuery] = useState('');
  const [selectedAppid, setSelectedAppid] = useState(null);
  const [toast, setToast] = useState('');
  const [loading, setLoading] = useState(true);
  const [enriching, setEnriching] = useState(false);
  const [clock, setClock] = useState(() => formatClock());
  const [controllerConnected, setControllerConnected] = useState(false);
  const [installStates, setInstallStates] = useState([]);
  const [pendingInstalls, setPendingInstalls] = useState([]);
  const [storeFeatured, setStoreFeatured] = useState(null);
  const [storeFeaturedLoading, setStoreFeaturedLoading] = useState(false);
  const [storeFeaturedError, setStoreFeaturedError] = useState('');
  const [storeQuery, setStoreQuery] = useState('');
  const [storeResults, setStoreResults] = useState(null);
  const [storeSearching, setStoreSearching] = useState(false);
  const [storeDetail, setStoreDetail] = useState(null);
  const [exeInfo, setExeInfo] = useState(null);
  const [oskTarget, setOskTarget] = useState(null);
  const [oskShift, setOskShift] = useState(false);
  const [oskSymbols, setOskSymbols] = useState(false);
  const { soundOn, playSound, toggleSound } = useSfx();

  const scannedRef = useRef(false);
  const focusKeyRef = useRef('');
  const librarySearchRef = useRef(null);
  const controlRef = useRef({});
  const detailRequestRef = useRef(0);
  const lastInstalledSigRef = useRef(null);
  const pointerModeRef = useRef(false);

  const demoMode = !loading && !profile.found && profile.library.length === 0;
  const allGames = profile.library.length ? profile.library : demoMode ? DEMO_LIBRARY : [];

  const stateById = useMemo(
    () => new Map(installStates.map((state) => [String(state.appid), state])),
    [installStates],
  );

  // Games with a manifest (installed or still downloading) belong in the
  // library; live manifest state keeps their progress current between scans.
  const libraryGames = useMemo(() => {
    return allGames
      .map((game) => {
        const state = stateById.get(String(game.appid));
        if (!state) return game;
        return {
          ...game,
          installed: state.installed,
          downloading: !state.installed && (state.updating || state.bytesToDownload > 0 || state.bytesDownloaded > 0),
          progress: state.progress,
          bytesDownloaded: state.bytesDownloaded,
          bytesToDownload: state.bytesToDownload,
        };
      })
      .filter((game) => game.installed || game.downloading);
  }, [allGames, stateById]);

  const installedGames = useMemo(() => libraryGames.filter((game) => game.installed), [libraryGames]);
  const readyGames = useMemo(
    () => allGames.filter((game) => {
      const state = stateById.get(String(game.appid));
      if (!state) return !game.installed && !game.downloading;
      const downloading = !state.installed && (state.updating || state.bytesToDownload > 0 || state.bytesDownloaded > 0);
      return !state.installed && !downloading;
    }),
    [allGames, stateById],
  );
  const ownedById = useMemo(() => new Map(allGames.map((game) => {
    const state = stateById.get(String(game.appid));
    if (!state) return [game.appid, game];
    return [game.appid, {
      ...game,
      installed: state.installed,
      downloading: !state.installed && (state.updating || state.bytesToDownload > 0 || state.bytesDownloaded > 0),
      progress: state.progress,
    }];
  })), [allGames, stateById]);

  const selectedGame = useMemo(() => {
    return libraryGames.find((game) => game.appid === selectedAppid) || libraryGames[0] || null;
  }, [libraryGames, selectedAppid]);

  const recent = useMemo(() => libraryGames.slice(0, 16), [libraryGames]);

  useEffect(() => {
    if (!hasApi || !selectedGame?.appid) {
      setExeInfo(null);
      return undefined;
    }
    let alive = true;
    window.api.steam.gameExe(selectedGame.appid)
      .then((info) => {
        if (alive) setExeInfo({ appid: String(selectedGame.appid), ...info });
      })
      .catch(() => {
        if (alive) setExeInfo(null);
      });
    return () => {
      alive = false;
    };
  }, [selectedGame?.appid]);

  const downloads = useMemo(
    () => installStates.filter((state) => state.updating || state.bytesDownloaded < state.bytesToDownload),
    [installStates],
  );

  const waiting = useMemo(
    () => pendingInstalls
      .filter((appid) => {
        const state = installStates.find((item) => item.appid === appid);
        return !state || (!state.installed && !state.updating && state.bytesDownloaded === 0);
      })
      .map((appid) => allGames.find((game) => game.appid === appid) || { appid, name: `Steam App ${appid}` }),
    [pendingInstalls, installStates, allGames],
  );

  const downloadCount = downloads.length + waiting.length;

  useEffect(() => {
    const timer = setInterval(() => setClock(formatClock()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(''), 3600);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (loading) return;
    if (selectedAppid && libraryGames.some((game) => game.appid === selectedAppid)) return;
    setSelectedAppid(libraryGames[0]?.appid || null);
  }, [loading, libraryGames, selectedAppid]);

  const mergeDetails = (base, detailMap) => {
    const merged = base.map((game) => {
      const extra = detailMap[game.appid];
      if (!extra) return game;
      if (extra.type && !['game', 'demo'].includes(extra.type)) return null;
      return { ...game, ...extra, pending: false };
    }).filter(Boolean);
    merged.sort((a, b) => a.name.localeCompare(b.name));
    return merged;
  };

  const refresh = async () => {
    if (!hasApi) {
      setLoading(false);
      return;
    }

    if (!profile.library.length) setLoading(true);
    try {
      const result = await window.api.steam.find();
      setProfile(result);
      setLoading(false);

      const pending = result.library.filter((game) => game.pending).map((game) => game.appid);
      if (pending.length) {
        setEnriching(true);
        try {
          const detailMap = await window.api.steam.details(pending);
          const merged = mergeDetails(result.library, detailMap);
          setProfile((current) => ({
            ...current,
            // Installed games stay visible even if metadata lookup failed.
            library: merged.filter((game) => !game.pending || game.installed),
          }));
        } finally {
          setEnriching(false);
        }
      }

      setToast(result.found ? `${result.library.filter((game) => game.installed).length} installed Steam games` : 'Steam not found — showing demo data');
    } catch (error) {
      setLoading(false);
      setToast(`Could not scan Steam: ${error.message}`);
    }
  };

  useEffect(() => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasApi) return undefined;
    let alive = true;
    const poll = async () => {
      try {
        const list = await window.api.steam.installStates();
        if (alive) setInstallStates(list);
      } catch {
        // Transient Steam file locks are expected while installing.
      }
    };
    poll();
    const timer = setInterval(poll, 2500);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  const installedSig = useMemo(
    () => installStates.filter((state) => state.installed).map((state) => state.appid).sort().join('|'),
    [installStates],
  );

  useEffect(() => {
    if (!installedSig) return;
    if (lastInstalledSigRef.current !== null && lastInstalledSigRef.current !== installedSig) {
      refresh();
    }
    lastInstalledSigRef.current = installedSig;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [installedSig]);

  useEffect(() => {
    setPendingInstalls((current) => {
      const next = current.filter((appid) => !installStates.some((state) => state.appid === appid && state.installed));
      return next.length === current.length ? current : next;
    });
  }, [installStates]);

  useEffect(() => {
    if (view !== 'home' || storeFeatured || storeFeaturedLoading || !hasApi) return;
    setStoreFeaturedLoading(true);
    setStoreFeaturedError('');
    window.api.steam.storeFeatured()
      .then((data) => setStoreFeatured(data))
      .catch((error) => setStoreFeaturedError(error.message || 'Could not reach the Steam Store.'))
      .finally(() => setStoreFeaturedLoading(false));
  }, [view, storeFeatured, storeFeaturedLoading]);

  const runStoreSearch = async (term) => {
    const text = String(term || '').trim();
    if (!hasApi) {
      setToast('Steam search requires running inside Electron');
      return;
    }
    if (!text) {
      setStoreResults(null);
      return;
    }
    playSound('select');
    setStoreSearching(true);
    try {
      const data = await window.api.steam.storeSearch(text);
      setStoreResults(data);
    } catch (error) {
      setStoreResults({ items: [], total: 0, error: error.message || 'Steam search failed.' });
    } finally {
      setStoreSearching(false);
    }
  };

  useEffect(() => {
    if (view !== 'home' || !hasApi) return undefined;
    const text = storeQuery.trim();
    if (!text) {
      setStoreResults(null);
      return undefined;
    }
    if (text.length < 2) return undefined;
    const timer = setTimeout(() => runStoreSearch(text), 420);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeQuery, view]);

  const retryFeatured = () => {
    setStoreFeatured(null);
    setStoreFeaturedError('');
  };

  const launchGame = async (game) => {
    playSound('select');
    if (!hasApi) {
      setToast('Launch requires running inside Electron');
      return;
    }
    if (game.downloading) {
      setView('downloads');
      setToast(`${game.name} is downloading — ${Math.round((game.progress || 0) * 100)}%`);
      return;
    }
    const result = await window.api.steam.launch(game.appid);
    if (result.ok) {
      setToast(result.direct ? `Launching ${game.name}…` : `Launching ${game.name} with Steam…`);
    } else {
      setToast(`Could not launch: ${result.error}`);
    }
  };

  const launchSteamClient = async () => {
    playSound('select');
    if (!hasApi) return;
    const result = await window.api.steam.launchSteam();
    setToast(result.ok ? 'Opening Steam…' : `Could not open Steam: ${result.error}`);
  };

  const editGameExe = async (game) => {
    if (!hasApi || !game?.appid) return;
    playSound('select');
    const picked = await window.api.steam.pickGameExe(game.appid);
    if (!picked.ok) {
      if (!picked.canceled) setToast(`Could not pick an executable: ${picked.error}`);
      return;
    }
    const saved = await window.api.steam.setGameExe(game.appid, picked.path);
    if (!saved.ok) {
      setToast(`Could not save executable: ${saved.error}`);
      return;
    }
    const info = await window.api.steam.gameExe(game.appid);
    setExeInfo({ appid: String(game.appid), ...info });
    setToast(`Executable for ${game.name} updated.`);
  };

  const installGame = async (game) => {
    playSound('install');
    if (!hasApi) {
      setToast('Install requires running inside Electron');
      return;
    }
    const result = await window.api.steam.install(game.appid);
    if (result.ok) {
      setStoreDetail(null);
      setPendingInstalls((current) => (current.includes(game.appid) ? current : [...current, game.appid]));
      setToast(`Downloading ${game.name || 'game'} in the background — progress shows here.`);
      setView('downloads');
    } else {
      setToast(`Could not install: ${result.error}`);
    }
  };

  const buyGame = async (game) => {
    playSound('select');
    if (!hasApi) {
      setToast('Steam checkout requires running inside Electron');
      return;
    }
    const result = await window.api.steam.buy(game.appid);
    setToast(result.ok ? 'Opening Steam to complete your purchase…' : `Could not open Steam: ${result.error}`);
  };

  const openWebStore = async (game) => {
    playSound('select');
    if (!hasApi) return;
    const result = await window.api.steam.web(game?.appid);
    setToast(result.ok ? 'Opening the Steam Store page…' : `Could not open Steam: ${result.error}`);
  };

  const openStoreApp = async (appid) => {
    if (!hasApi) {
      setToast('Store requires running inside Electron');
      return;
    }
    playSound('select');
    const request = detailRequestRef.current + 1;
    detailRequestRef.current = request;
    setStoreDetail({ appid: String(appid), loading: true });
    setView('home');
    try {
      const data = await window.api.steam.storeApp(appid);
      if (detailRequestRef.current !== request) return;
      setStoreDetail(
        data
          ? { ...data, loading: false }
          : { appid: String(appid), loading: false, error: 'Steam has no store page for this item.' },
      );
    } catch (error) {
      if (detailRequestRef.current !== request) return;
      setStoreDetail({ appid: String(appid), loading: false, error: error.message || 'Could not load this game.' });
    }
  };

  const primary = (game) => {
    if (!game) return;
    if (game.downloading) launchGame(game);
    else if (game.installed) launchGame(game);
    else installGame(game);
  };

  /* ── Spatial navigation / controller focus ─────────────────── */

  const NAV_SELECTOR = [
    '.console-tabs button',
    '.topbar .icon-btn',
    '.recent-tile',
    '.home-screen .pill',
    '.info-card__edit',
    '.library-controls .console-search',
    '.game-tile__art',
    '.store-search-input',
    '.store-search__button',
    '.store-feature',
    '.store-card',
    '.store-close',
    '.store-detail .pill',
    '.ready-card',
    '.osk-key',
    '.osk__action',
    '.osk__close',
  ].join(',');

  const navFocus = (element, source = 'keyboard') => {
    if (!element) return;
    const root = document.documentElement;
    if (source === 'pad') root.classList.add('controller-active');
    else root.classList.remove('controller-active');
    pointerModeRef.current = false;
    root.classList.remove('pointer-mode');
    document.querySelectorAll('.nav-focused').forEach((node) => node.classList.remove('nav-focused'));
    element.classList.add('nav-focused');
    element.focus({ preventScroll: true });
  };

  const getFocusables = () => {
    const scope = document.querySelector('.osk') || document.querySelector('.store-detail') || document.querySelector('.console');
    if (!scope) return [];
    return Array.from(scope.querySelectorAll(NAV_SELECTOR)).filter(
      (element) => element.offsetParent !== null && !element.disabled && element.getBoundingClientRect().width > 0,
    );
  };

  const moveFocus = (dx, dy, source = 'keyboard') => {
    const items = getFocusables();
    if (!items.length) return;

    const current = document.activeElement;
    if (!items.includes(current)) {
      navFocus(items[0], source);
      playSound('move');
      return;
    }

    const rect = current.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let best = null;
    let bestScore = Infinity;

    for (const element of items) {
      if (element === current) continue;
      const candidate = element.getBoundingClientRect();
      const ex = candidate.left + candidate.width / 2;
      const ey = candidate.top + candidate.height / 2;
      const h = ex - cx;
      const v = ey - cy;

      if (dx > 0 && h < 4) continue;
      if (dx < 0 && h > -4) continue;
      if (dy > 0 && v < 4) continue;
      if (dy < 0 && v > -4) continue;

      const primaryDistance = dx ? Math.abs(h) : Math.abs(v);
      const secondaryDistance = dx ? Math.abs(v) : Math.abs(h);
      const crossSize = dx ? rect.height : rect.width;
      let score = primaryDistance + secondaryDistance * 3;
      if (secondaryDistance < Math.max(20, crossSize * 0.55)) score -= 90;
      if (secondaryDistance > primaryDistance * 2.2) score += 220;

      if (score < bestScore) {
        bestScore = score;
        best = element;
      }
    }

    if (best) {
      navFocus(best, source);
      best.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
      playSound('move');
      return;
    }

    // No focus target in that direction: scroll long store/detail pages.
    if (dy) {
      const scroller = current.closest('.store-detail__scroll, .screen-scroll, .home-scroll');
      if (scroller) {
        scroller.scrollBy({ top: dy * 280, behavior: 'smooth' });
        playSound('move');
      }
    }
  };

  const changeView = (next) => {
    if (oskTarget) setOskTarget(null);
    if (storeDetail) setStoreDetail(null);
    if (next === view) return;
    setView(next);
    playSound('tab');
  };

  const closeStoreDetail = () => {
    setStoreDetail(null);
    setTimeout(() => {
      const card = document.querySelector('.store-grid .store-card, .rail__row .store-card');
      const fallback = document.querySelector('.store-search__button');
      navFocus(card || fallback);
    }, 40);
  };

  const back = () => {
    playSound('back');
    if (oskTarget) {
      closeOsk();
      return;
    }
    if (storeDetail) {
      closeStoreDetail();
      return;
    }
    if (view !== 'home') setView('home');
  };

  const cycleTab = (direction) => {
    if (oskTarget) setOskTarget(null);
    const order = ['home', 'library', 'downloads'];
    const index = Math.max(0, order.indexOf(view));
    changeView(order[(index + direction + order.length) % order.length]);
  };

  const confirmFocused = () => {
    const active = document.activeElement;
    if (oskTarget && !active?.matches?.('.osk-key, .osk__action, .osk__close')) {
      navFocus(document.querySelector('.osk-key'));
      return;
    }
    if (active?.tagName === 'INPUT') {
      openOsk(active.dataset.osk || 'library');
      return;
    }
    if (active?.matches?.('.recent-tile')) {
      const game = installedGames.find((item) => item.appid === active.dataset.appid);
      if (game) {
        if (game.appid === selectedGame?.appid) launchGame(game);
        else setSelectedAppid(game.appid);
      }
      return;
    }
    if (active?.tagName === 'BUTTON') {
      playSound('select');
      active.click();
      return;
    }
    if (selectedGame) primary(selectedGame);
  };

  const secondaryAction = () => {
    if (oskTarget) return;
    const appid = document.activeElement?.closest?.('[data-appid]')?.dataset.appid;
    const game = allGames.find((item) => item.appid === appid) || selectedGame;
    if (game) installGame(game);
  };

  const storeAction = () => {
    if (oskTarget) return;
    const detailAppid = storeDetail?.appid;
    const appid = detailAppid || document.activeElement?.closest?.('[data-appid]')?.dataset.appid;
    if (appid) openWebStore({ appid });
    else focusStoreSearch();
  };

  const focusForView = (targetView) => {
    if (targetView === 'home') {
      const tile = document.querySelector(`.recent-tile[data-appid="${selectedGame?.appid}"]`) || document.querySelector('.recent-tile');
      navFocus(tile || document.querySelector('.home-screen .pill'));
    } else if (targetView === 'library') {
      navFocus(document.querySelector('.library-grid .game-tile__art') || document.querySelector('.library-controls .console-search'));
    } else {
      navFocus(document.querySelector('.ready-card') || document.querySelector('.download-card'));
    }
  };

  useEffect(() => {
    if (loading || oskTarget || focusKeyRef.current === view) return undefined;
    focusKeyRef.current = view;
    const timer = setTimeout(() => focusForView(view), 190);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, loading, oskTarget]);

  // When a detail sheet opens or finishes loading, put controller focus inside it.
  useEffect(() => {
    if (!storeDetail || storeDetail.loading || oskTarget) return;
    if (pointerModeRef.current) return;
    const target = document.querySelector('.store-detail .pill--play, .store-detail .pill--buy, .store-close');
    if (target) setTimeout(() => navFocus(target), 30);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeDetail?.appid, storeDetail?.loading]);

  const focusStoreSearch = () => {
    if (view !== 'home') changeView('home');
    setTimeout(() => {
      document.documentElement.classList.remove('pointer-mode');
      document.getElementById('home-store')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      document.querySelector('.store-search-input')?.focus();
    }, 200);
  };

  /* ── Built-in on-screen keyboard (controller text entry) ───── */

  const oskValue = oskTarget === 'store' ? storeQuery : query;
  const setOskValue = oskTarget === 'store' ? setStoreQuery : setQuery;

  const oskInputSelector = (target = oskTarget) =>
    target === 'store' ? '.store-search-input' : '.library-controls .console-search';

  const openOsk = (target) => {
    if (!target) return;
    playSound('select');
    if (target === 'store') {
      if (view !== 'home') setView('home');
      document.getElementById('home-store')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    } else {
      setView('library');
    }
    setOskTarget(target);
    setOskShift(false);
    setOskSymbols(false);
    setTimeout(() => navFocus(document.querySelector('.osk-key')), 60);
  };

  const closeOsk = () => {
    const target = oskTarget;
    setOskTarget(null);
    setTimeout(() => {
      const input = document.querySelector(oskInputSelector(target));
      if (input) navFocus(input);
    }, 50);
  };

  const oskType = (char) => {
    setOskValue((current) => `${current}${char}`.slice(0, 90));
  };

  const oskBackspace = () => {
    setOskValue((current) => current.slice(0, -1));
  };

  const oskClear = () => {
    setOskValue('');
  };

  const oskDone = () => {
    const target = oskTarget;
    const text = (target === 'store' ? storeQuery : query).trim();
    setOskTarget(null);
    playSound('back');
    setTimeout(() => {
      const input = document.querySelector(oskInputSelector(target));
      if (input) navFocus(input);
    }, 50);
    if (target === 'store' && text) runStoreSearch(text);
  };

  /* ── Keyboard ─────────────────────────────────────────────── */

  useEffect(() => {
    const onKeyDown = (event) => {
      const target = event.target;
      const inField = target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(target.tagName);
      pointerModeRef.current = false;
      document.documentElement.classList.remove('pointer-mode');

      if (event.key === 'F11') {
        event.preventDefault();
        if (hasApi) window.api.window.fullscreen();
        return;
      }

      if (oskTarget) {
        if (event.key === 'Escape') {
          event.preventDefault();
          back();
          return;
        }
        if (event.key === 'Backspace') {
          event.preventDefault();
          oskBackspace();
          return;
        }
        if (event.key === 'Enter') {
          event.preventDefault();
          confirmFocused();
          return;
        }
        if (event.key === ' ') {
          event.preventDefault();
          oskType(' ');
          return;
        }
        if (event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey) {
          event.preventDefault();
          oskType(event.key);
          return;
        }
      }

      if (event.key === 'Escape') {
        event.preventDefault();
        if (inField) {
          target.blur();
          document.documentElement.classList.remove('controller-active');
          document.querySelectorAll('.nav-focused').forEach((node) => node.classList.remove('nav-focused'));
        } else {
          back();
        }
        return;
      }

      if (inField) return;

      if (event.key === 'ArrowLeft') { event.preventDefault(); moveFocus(-1, 0); return; }
      if (event.key === 'ArrowRight') { event.preventDefault(); moveFocus(1, 0); return; }
      if (event.key === 'ArrowUp') { event.preventDefault(); moveFocus(0, -1); return; }
      if (event.key === 'ArrowDown') { event.preventDefault(); moveFocus(0, 1); return; }
      if (event.key === 'Enter') { event.preventDefault(); confirmFocused(); return; }

      const key = event.key.toLowerCase();
      if (key === 'l') changeView('library');
      else if (key === 's') focusStoreSearch();
      else if (key === 'g') changeView('home');
      else if (key === 'd') changeView('downloads');
      else if (key === 'i') secondaryAction();
      else if (key === '/') focusStoreSearch();
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  useEffect(() => {
    const onPointerDown = (event) => {
      if (event.target.closest?.('button')) playSound('select');
    };
    window.addEventListener('pointerdown', onPointerDown);
    return () => window.removeEventListener('pointerdown', onPointerDown);
  }, [playSound]);

  useEffect(() => {
    const onMouseMove = () => {
      pointerModeRef.current = true;
      document.documentElement.classList.add('pointer-mode');
      document.documentElement.classList.remove('controller-active');
      document.querySelectorAll('.nav-focused').forEach((node) => node.classList.remove('nav-focused'));
    };
    window.addEventListener('mousemove', onMouseMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMouseMove);
  }, []);

  controlRef.current = {
    moveFocus: (dx, dy) => moveFocus(dx, dy, 'pad'),
    confirm: confirmFocused,
    back,
    secondary: secondaryAction,
    store: storeAction,
    tab: cycleTab,
  };

  /* ── Gamepad (standard mapping: Xbox / DualSense / DualShock) ── */

  useEffect(() => {
    let raf;
    const REPEAT_DELAY = 420;
    const REPEAT_RATE = 130;
    const state = {
      buttons: [],
      repeatAt: {},
      axisAt: 0,
      axisDir: '',
      connected: false,
      lastId: '',
    };

    const rumble = (pad, weak = 0.22, strong = 0.1, duration = 50) => {
      try {
        pad.vibrationActuator?.playEffect('dual-rumble', {
          startDelay: 0,
          duration,
          weakMagnitude: weak,
          strongMagnitude: strong,
        });
      } catch {
        // Rumble is optional.
      }
    };

    const tick = () => {
      try {
        const pads = navigator.getGamepads ? navigator.getGamepads() : [];
        const pad = Array.from(pads).find((item) => item && item.connected);

        if (pad) {
          if (!state.connected || state.lastId !== pad.id) {
            state.connected = true;
            state.lastId = pad.id;
            state.buttons = [];
            state.repeatAt = {};
            setControllerConnected(true);
            document.documentElement.classList.add('controller-active');
            pointerModeRef.current = false;
            document.documentElement.classList.remove('pointer-mode');
            setToast(`Controller connected: ${pad.id.split('(')[0].trim()}`);
          }

          const controls = controlRef.current;
          const pressed = (index) => Boolean(pad.buttons[index]?.pressed);
          const edge = (index) => pressed(index) && !state.buttons[index];

          const holdMove = (index, dx, dy) => {
            if (!pressed(index)) {
              delete state.repeatAt[index];
              return;
            }
            const now = performance.now();
            if (!state.buttons[index]) {
              controls.moveFocus(dx, dy);
              state.repeatAt[index] = now + REPEAT_DELAY;
            } else if (state.repeatAt[index] && now >= state.repeatAt[index]) {
              controls.moveFocus(dx, dy);
              state.repeatAt[index] = now + REPEAT_RATE;
            }
          };

          holdMove(12, 0, -1);
          holdMove(13, 0, 1);
          holdMove(14, -1, 0);
          holdMove(15, 1, 0);

          if (edge(0)) {
            controls.confirm();
            rumble(pad, 0.24, 0.12, 55);
          }
          if (edge(1)) {
            controls.back();
            rumble(pad, 0.16, 0.08, 45);
          }
          if (edge(2)) controls.secondary();
          if (edge(3)) controls.store();
          if (edge(4)) controls.tab(-1);
          if (edge(5)) controls.tab(1);

          const ax = pad.axes[0] || 0;
          const ay = pad.axes[1] || 0;
          const now = performance.now();
          const dir = Math.abs(ax) < 0.55 && Math.abs(ay) < 0.55
            ? ''
            : Math.abs(ax) > Math.abs(ay)
              ? ax > 0 ? 'right' : 'left'
              : ay > 0 ? 'down' : 'up';

          if (dir && dir !== state.axisDir) {
            const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
            const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
            controls.moveFocus(dx, dy);
            state.axisAt = now + REPEAT_DELAY;
            state.axisDir = dir;
          } else if (dir && now >= state.axisAt) {
            const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
            const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
            controls.moveFocus(dx, dy);
            state.axisAt = now + REPEAT_RATE;
          } else if (!dir) {
            state.axisDir = '';
          }

          state.buttons = pad.buttons.map((button) => button.pressed);
        } else if (state.connected) {
          state.connected = false;
          state.lastId = '';
          setControllerConnected(false);
          document.documentElement.classList.remove('controller-active');
        }
      } catch {
        // Ignore transient gamepad API errors.
      }

      raf = requestAnimationFrame(tick);
    };

    raf = requestAnimationFrame(tick);

    const onConnect = (event) => {
      pointerModeRef.current = false;
      document.documentElement.classList.remove('pointer-mode');
      document.documentElement.classList.add('controller-active');
      setControllerConnected(true);
      setToast(`Controller connected: ${event.gamepad.id.split('(')[0].trim()}`);
    };
    const onDisconnect = () => {
      setControllerConnected(false);
      document.documentElement.classList.remove('controller-active');
    };

    window.addEventListener('gamepadconnected', onConnect);
    window.addEventListener('gamepaddisconnected', onDisconnect);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('gamepadconnected', onConnect);
      window.removeEventListener('gamepaddisconnected', onDisconnect);
    };
  }, []);

  const toggleFullscreen = () => {
    if (hasApi) window.api.window.fullscreen();
  };

  const closeApp = () => {
    if (hasApi) window.api.window.close();
  };

  const detailOwned = storeDetail?.appid ? ownedById.get(String(storeDetail.appid)) : null;

  return (
    <div className="console" data-view={view} data-detail={storeDetail ? 'open' : 'closed'}>
      <div className="backdrop" key={selectedGame?.appid || 'empty'}>
        <SmartImage
          sources={[
            selectedGame?.heroImage,
            selectedGame?.appid && heroUrl(selectedGame.appid),
            selectedGame?.headerImage,
            selectedGame?.appid && headerUrl(selectedGame.appid),
          ]}
          alt=""
          className="backdrop__image"
          fallback={<FallbackArt game={selectedGame || { name: 'Nova' }} className="backdrop__fallback" />}
        />
      </div>
      <div className={`backdrop__scrim backdrop__scrim--${view}`} />
      <Particles />

      <Topbar
        view={view}
        onNavigate={changeView}
        clock={clock}
        onSearch={focusStoreSearch}
        onFullscreen={toggleFullscreen}
        onClose={closeApp}
        soundOn={soundOn}
        onToggleSound={toggleSound}
        controllerConnected={controllerConnected}
        downloadCount={downloadCount}
        profile={profile.profile}
        onLaunchSteam={launchSteamClient}
      />

      {loading ? (
        <BootScreen />
      ) : (
        <>
          {view === 'home' && (
            <div className="home-scroll">
              <div className="home-top">
                <RecentStrip
                  games={recent}
                  selectedId={selectedGame?.appid}
                  onSelect={(game) => setSelectedAppid(game.appid)}
                  onLibrary={() => changeView('library')}
                />
                <HomeScreen
                  game={selectedGame}
                  onPrimary={primary}
                  onBrowse={(game) => (game ? openStoreApp(game.appid) : focusStoreSearch())}
                  onEditExe={editGameExe}
                  exeInfo={exeInfo && exeInfo.appid === String(selectedGame?.appid) ? exeInfo : null}
                />
              </div>
              <HomeStore
                featured={storeFeatured}
                featuredLoading={storeFeaturedLoading}
                featuredError={storeFeaturedError}
                query={storeQuery}
                setQuery={setStoreQuery}
                results={storeResults}
                searching={storeSearching}
                onSearch={runStoreSearch}
                onOpen={openStoreApp}
                ownedById={ownedById}
                onRetry={retryFeatured}
                profile={profile}
                onKeyboard={() => openOsk('store')}
              />
            </div>
          )}

          {view === 'library' && (
            <LibraryScreen
              games={libraryGames}
              query={query}
              setQuery={setQuery}
              selectedId={selectedGame?.appid}
              onSelect={(game) => {
                setSelectedAppid(game.appid);
                setView('home');
              }}
              searchRef={librarySearchRef}
              profile={profile}
              onKeyboard={() => openOsk('library')}
            />
          )}

          {view === 'downloads' && (
            <DownloadsScreen
              downloads={downloads}
              waiting={waiting}
              readyGames={readyGames.filter((game) => !waiting.some((item) => item.appid === game.appid))}
              library={allGames}
              onInstall={installGame}
              profile={profile}
            />
          )}

          {enriching && (
            <div className="enrich-pill">
              <span className="boot-spinner" />
              Loading game details…
            </div>
          )}

          <HintBar
            view={view}
            controllerConnected={controllerConnected}
            detailOpen={Boolean(storeDetail)}
            keyboardOpen={Boolean(oskTarget)}
          />
        </>
      )}

      {oskTarget && (
        <OnScreenKeyboard
          target={oskTarget}
          value={oskValue}
          shift={oskShift}
          symbols={oskSymbols}
          onKey={oskType}
          onBackspace={oskBackspace}
          onClear={oskClear}
          onToggleShift={() => setOskShift((value) => !value)}
          onToggleSymbols={() => setOskSymbols((value) => !value)}
          onClose={back}
          onDone={oskDone}
        />
      )}

      {storeDetail && (
        <StoreDetail
          app={storeDetail}
          ownedGame={detailOwned}
          loading={Boolean(storeDetail.loading)}
          onClose={() => {
            playSound('back');
            closeStoreDetail();
          }}
          onBuy={buyGame}
          onInstall={installGame}
          onPlay={launchGame}
          onWeb={() => openWebStore(storeDetail)}
          onDownloads={() => {
            closeStoreDetail();
            setView('downloads');
          }}
        />
      )}

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
