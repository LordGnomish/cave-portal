const en = {
  busy: {
    title: 'One moment',
    sentence: 'We’re working on it.',
  },
  start: {
    title: 'Welcome home',
    sentence: 'Use the key behind your face, finger or phone code to sign in.',
    button: 'Sign in',
  },
  name: {
    title: 'What’s your name?',
    sentence: 'Write your name. Then make a key for this device with your face, finger or phone code.',
    label: 'Your name',
    button: 'Make my key',
  },
  ready: {
    title: (name: string) => 'Welcome, ' + name,
    sentence: 'Make a key for this device with your face, finger or phone code.',
    button: 'Make my key',
  },
  compare: {
    title: 'Check the digits',
    sentence: 'The same digits are on the other screen. If they are not the same, somebody else has used '
      + 'the link, so say no there.',
  },
  accepted: {
    title: 'Nearly there',
    sentence: 'Use your face or finger once more, and you’re in.',
    button: 'Sign in',
  },
  in: {
    title: 'You’re in',
    sentence: 'Taking you home.',
  },
  no: {
    'no-passkeys': {
      title: 'This device can’t use a key',
      sentence: 'This browser or device can’t use a key. Use a current browser on a device that unlocks '
        + 'with your face, finger or device code.',
    },
    'dead-link': {
      title: 'This link can’t be used',
      sentence: 'Ask the owner to make you a new one.',
    },
    stopped: {
      title: 'Nothing happened',
      sentence: 'Nothing was changed. You can try again.',
    },
    known: {
      title: 'This device already has a key',
      sentence: 'Just use it to sign in.',
    },
    refused: {
      title: 'That didn’t work',
      sentence: 'You can try again.',
    },
    lost: {
      title: 'The home isn’t answering',
      sentence: 'You can try again.',
    },
  },
  again: 'Try again',
  signIn: 'Go to sign in',
};

const doorWords: {en: typeof en; tr: typeof en} = {
  en,
  tr: {
    busy: {
      title: 'Bir dakika',
      sentence: 'Üzerinde çalışıyoruz.',
    },
    start: {
      title: 'Eve hoş geldin',
      sentence: 'Yüzünün, parmağının ya da telefon kodunun arkasındaki anahtarla giriş yap.',
      button: 'Giriş yap',
    },
    name: {
      title: 'Adın ne?',
      sentence: 'Adını yaz. Sonra bu cihaz için yüzün, parmağın ya da telefon kodunla bir anahtar '
        + 'oluştur.',
      label: 'Adın',
      button: 'Anahtarımı oluştur',
    },
    ready: {
      title: (name: string) => 'Merhaba ' + name,
      sentence: 'Bu cihaz için yüzün, parmağın ya da telefon kodunla bir anahtar oluştur.',
      button: 'Anahtarımı oluştur',
    },
    compare: {
      title: 'Rakamları karşılaştır',
      sentence: 'Aynı rakamlar diğer ekranda da yazıyor. Aynı değillerse bağlantıyı başkası kullanmış; '
        + 'orada “Hayır” de.',
    },
    accepted: {
      title: 'Neredeyse bitti',
      sentence: 'Yüzünü ya da parmağını bir kez daha kullan; sonra içeridesin.',
      button: 'Giriş yap',
    },
    in: {
      title: 'İçeridesin',
      sentence: 'Ev açılıyor.',
    },
    no: {
      'no-passkeys': {
        title: 'Bu cihaz anahtar kullanamıyor',
        sentence: 'Bu tarayıcı ya da cihaz anahtar kullanamıyor. Güncel bir tarayıcısı olan ve yüz, '
          + 'parmak ya da cihaz koduyla kilit açabilen bir cihaz kullan.',
      },
      'dead-link': {
        title: 'Bu bağlantı kullanılamıyor',
        sentence: 'Ev sahibinden senin için yeni bir bağlantı yapmasını iste.',
      },
      stopped: {
        title: 'Hiçbir şey olmadı',
        sentence: 'Hiçbir şey değişmedi. Yeniden deneyebilirsin.',
      },
      known: {
        title: 'Bu cihazın zaten bir anahtarı var',
        sentence: 'Onunla giriş yapman yeterli.',
      },
      refused: {
        title: 'Bu sefer olmadı',
        sentence: 'Yeniden deneyebilirsin.',
      },
      lost: {
        title: 'Ev yanıt vermiyor',
        sentence: 'Yeniden deneyebilirsin.',
      },
    },
    again: 'Yeniden dene',
    signIn: 'Giriş sayfasına git',
  },
};

export default doorWords;
