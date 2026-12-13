/* global __AMBIENTE__ */
const CONFIG_KEY = 'ytaf-configuration';

const configOptions = new Map([
  // Adon Ambiente: anúncios ficam ligados por padrão (respeita os termos do YouTube).
  ['enableAdBlock', { default: false, desc: 'Enable ad blocking' }],
  // --- Adon Ambiente: lâmpadas (valores iniciais podem vir do .env.local no build) ---
  ['ambienteAtivo', { default: true, desc: 'Mudar as lâmpadas com a cor do vídeo' }],
  ['tuyaRegiao', { default: __AMBIENTE__.regiao || 'us', desc: 'Região da Tuya (us, eu, cn, in…)' }],
  ['tuyaAccessId', { default: __AMBIENTE__.accessId || '', desc: 'Tuya Access ID' }],
  ['tuyaAccessSecret', { default: __AMBIENTE__.accessSecret || '', desc: 'Tuya Access Secret' }],
  ['deviceSala', { default: __AMBIENTE__.deviceSala || '', desc: 'Device ID da luz da sala' }],
  ['deviceAbajur', { default: __AMBIENTE__.deviceAbajur || '', desc: 'Device ID do abajur' }],
  ['upgradeThumbnails', { default: false, desc: 'Upgrade thumbnail quality' }],
  [
    'removeShorts',
    { default: false, desc: 'Remove Shorts from subscriptions' }
  ],
  ['enableSponsorBlock', { default: true, desc: 'Enable SponsorBlock' }],
  [
    'enableSponsorBlockSponsor',
    { default: true, desc: 'Skip sponsor segments' }
  ],
  ['enableSponsorBlockIntro', { default: true, desc: 'Skip intro segments' }],
  ['enableSponsorBlockOutro', { default: true, desc: 'Skip outro segments' }],
  [
    'enableSponsorBlockInteraction',
    {
      default: true,
      desc: 'Skip interaction reminder segments'
    }
  ],
  [
    'enableSponsorBlockSelfPromo',
    {
      default: true,
      desc: 'Skip self promotion segments'
    }
  ],
  [
    'enableSponsorBlockMusicOfftopic',
    {
      default: true,
      desc: 'Skip non-music segments in music videos'
    }
  ],
  [
    'enableSponsorBlockPreview',
    {
      default: false,
      desc: 'Skip recaps and previews'
    }
  ],
  [
    'hideLogo',
    {
      default: false,
      desc: 'Hide YouTube logo'
    }
  ],
  [
    'showWatch',
    {
      default: false,
      desc: 'Display time in UI'
    }
  ],
  [
    'forceHighResVideo',
    {
      default: false,
      desc: 'Force max resolution video playback'
    }
  ],
  [
    'removeEndscreen',
    {
      default: false,
      desc: 'Remove end screens from video'
    }
  ],
  [
    'autoAccountSelect',
    {
      default: false,
      desc: 'Bypass initial account selection on startup'
    }
  ]
]);

const defaultConfig = (() => {
  let ret = {};
  for (const [k, v] of configOptions) {
    ret[k] = v.default;
  }
  return ret;
})();

/** @type {Record<string, DocumentFragment>} as const */
const configFrags = (() => {
  let ret = {};
  for (const k of configOptions.keys()) {
    ret[k] = new DocumentFragment();
  }
  return ret;
})();

function loadStoredConfig() {
  const storage = window.localStorage.getItem(CONFIG_KEY);

  if (storage === null) {
    console.info('Config not set; using defaults.');
    return null;
  }

  try {
    return JSON.parse(storage);
  } catch (err) {
    console.warn('Error parsing stored config:', err);
    return null;
  }
}

// Use defaultConfig as a prototype so writes to localConfig don't change it.
let localConfig = loadStoredConfig() ?? Object.create(defaultConfig);

function configExists(key) {
  return configOptions.has(key);
}

export function configGetDesc(key) {
  if (!configExists(key)) {
    throw new Error('tried to get desc for unknown config key: ' + key);
  }

  return configOptions.get(key).desc;
}

export function configRead(key) {
  if (!configExists(key)) {
    throw new Error('tried to read unknown config key: ' + key);
  }

  if (localConfig[key] === undefined) {
    console.warn(
      'Populating key',
      key,
      'with default value',
      defaultConfig[key]
    );

    localConfig[key] = defaultConfig[key];
  }

  return localConfig[key];
}

export function configWrite(key, value) {
  if (!configExists(key)) {
    throw new Error('tried to write unknown config key: ' + key);
  }

  const oldValue =
    localConfig[key] !== undefined ? localConfig[key] : defaultConfig[key];

  console.info('Changing key', key, 'from', oldValue, 'to', value);
  localConfig[key] = value;
  const completo = {};
  for (const k of configOptions.keys()) {
    completo[k] =
      localConfig[k] !== undefined ? localConfig[k] : defaultConfig[k];
  }
  window.localStorage[CONFIG_KEY] = JSON.stringify(completo);

  configFrags[key].dispatchEvent(
    new CustomEvent('ytafConfigChange', {
      detail: { key, newValue: value, oldValue }
    })
  );
}

/**
 * Add a listener for changes in the value of a specified config option
 * @param {string} key Config option to monitor
 * @param {(evt: Event) => void} callback Function to be called on change
 */
export function configAddChangeListener(key, callback) {
  const frag = configFrags[key];

  frag.addEventListener('ytafConfigChange', callback);
}

/**
 * Remove a listener for changes in the value of a specified config option
 * @param {string} key Config option to monitor
 * @param {(evt: Event) => void} callback Function to be called on change
 */
export function configRemoveChangeListener(key, callback) {
  const frag = configFrags[key];

  frag.removeEventListener('ytafConfigChange', callback);
}

/**
 * O .env.local vira o padrão do build. Um valor salvo vazio (painel aberto
 * antes desses campos existirem) escondia esse padrão: preenche de novo.
 */
const chavesDoBuild = [
  'tuyaRegiao',
  'tuyaAccessId',
  'tuyaAccessSecret',
  'deviceSala',
  'deviceAbajur'
];

let preencheuDoBuild = false;
for (const key of chavesDoBuild) {
  if (!localConfig[key] && defaultConfig[key]) {
    localConfig[key] = defaultConfig[key];
    preencheuDoBuild = true;
  }
}
if (preencheuDoBuild) {
  const completo = {};
  for (const key of configOptions.keys()) {
    completo[key] =
      localConfig[key] !== undefined ? localConfig[key] : defaultConfig[key];
  }
  window.localStorage[CONFIG_KEY] = JSON.stringify(completo);
}
