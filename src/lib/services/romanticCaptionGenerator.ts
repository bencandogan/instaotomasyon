// Evlilik İlanları - Spam Önleyici & Dinamik Aşk Cümleleri ve Şiir Üreticisi
// Her Instagram Reels videosuna özgün, duygusal ve kaliteli Türkçe şiir/aşk sözleri ekler.

export interface RomanticCaptionOptions {
  category?: string;
  customTopic?: string;
  includeCta?: boolean;
}

const POEMS_AND_QUOTES: Array<{ author: string; text: string; theme: string }> = [
  {
    author: 'Cemal Süreya',
    text: 'Öyle birini sev ki; sen onun için ölümü göze alırken, o senin için yaşamayı seçsin...\nBazen sadece bir bakış yeter, ömürlük bir sevdaya mühür vurmaya.',
    theme: 'Ömürlük Sevda',
  },
  {
    author: 'Özdemir Asaf',
    text: 'Sana gitme demeyeceğim,\nÜşüyorsun ceketimi al.\nGünün en güzel saatleri bunlar,\nYanımda kal.\nSeninle geçen her saniye, ömrüme ömür katıyor.',
    theme: 'Yanımda Kal',
  },
  {
    author: 'Cahit Sıtkı Tarancı',
    text: 'Gözlerinin içine baktığında tüm fırtınaların dindiği bir liman bulmak...\nİşte evlilik, aynı gökyüzü altında iki kalbin tek bir dua olmasıdır.',
    theme: 'Huzur ve Güven',
  },
  {
    author: 'Nazım Hikmet',
    text: 'Seni düşünmek güzel şey, ümitli şey,\nDünyanın en güzel sesinden en güzel şarkıyı dinlemek gibi bir şey...\nBir kalbe yuva olmak ne büyük nimettir.',
    theme: 'Ümit Dolu Aşk',
  },
  {
    author: 'Mevlana Celaleddin-i Rumi',
    text: 'Nasip, çok güzel bir ihtimaldir.\nAllah ne yazdıysa o olur; sabret, bekle ve duanı eksik etme.\nGönlüne düşen sevda, vakti gelince kaderine yazılır.',
    theme: 'Kader ve Nasip',
  },
  {
    author: 'Şems-i Tebrizi',
    text: 'Sevmek bu kadar güzelse, kim bilir sevmeyi yaratan ne kadar güzeldir.\nKalbin temizse, nasibin de kalbin gibi temiz bir insandır.',
    theme: 'Temiz Kalp',
  },
  {
    author: 'Turgut Uyar',
    text: 'Bir bozuk saattir yüreğim, hep sende durur.\nDünyanın bütün karmaşasından kaçıp sığındığım tek yer senin tebessümündür.',
    theme: 'Sığınak',
  },
  {
    author: 'Attila İlhan',
    text: 'Ben sana mecburum bilemezsin,\nAdını mıh gibi aklımda tutuyorum...\nHayatın en güzel yanı, elini tuttuğunda hiçbir şeyden korkmamaktır.',
    theme: 'Bağlılık',
  },
  {
    author: 'Ümit Yaşar Oğuzcan',
    text: 'Bütün kapılar kapansa da bir kapı vardır ardına kadar açık;\nO da seni gerçekten ve menfaatsizce seven bir yüreğin kapısıdır.',
    theme: 'Samimi Sevgi',
  },
  {
    author: 'Sezai Karakoç',
    text: 'Kaderin üstünde bir kader vardır.\nİki insan birbirinin nasibiyse, aralarındaki binlerce kilometre bile bir adımdan farksızdır.',
    theme: 'Kader Bağı',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Doğru insan, seni değiştirmeye çalışan değil;\nSeninle birlikte dünyayı güzelleştiren, kusurlarını sevgiyle örten insandır.',
    theme: 'Doğru İnsan',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Evlilik sadece bir imza değil;\nİki farklı dünyanın aynı kıbleye dönmesi, aynı sevinçle gülüp aynı sabırla imtihanları aşmasıdır.',
    theme: 'Kutsal Yuva',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Seni sadece bugünün için değil, ağaran saçlarınla, titreyen ellerinle sevecek bir eş nasip olsun ömrüne...\nHuzur dolu bir tebessüm her şeye bedeldir.',
    theme: 'Ömür Boyu Birliktelik',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Bazen bir fincan kahvede, bazen bir sahil yürüyüşünde başlar hayatın en güzel yolculuğu.\nYüreğinde sevgi taşıyan herkese hayırlı bir kapı açılsın.',
    theme: 'Hayırlı Başlangıçlar',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Gözlerin konuştuğu, dillerin sustuğu anlar vardır ya...\nİşte o an, kalbinin sahibini bulduğunu hissedersin. Aşk sabırla güzelleşir.',
    theme: 'Gözlerin Dili',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Herkes sever ama herkes sadakatle kalamaz.\nGerçek sevgi; varlıkta da yoklukta da aynı şefkatle sarılabilmektir.',
    theme: 'Sadakat ve Şefkat',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Nasibin olan insan, kalbini yormaz.\nSana huzur verir, seni dinginleştirir ve dünyayı daha yaşanılır kılar.',
    theme: 'Huzur Veren İnsan',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Bir insanın en güzel süsü, sevdiği insana olan bağlılığı ve terbiyesidir.\nHayırlı bir eş, dünyadaki en kıymetli hazinedir.',
    theme: 'Hayırlı Eş',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Birlikte yaşlanmak değil, birlikte çocuk kalabilmektir sevda.\nHer yeni güne birbirine şükrederek uyanan çiftlerden olmak duasıyla...',
    theme: 'Birlikte Yaşlanmak',
  },
  {
    author: 'Gönülden Sözler',
    text: 'Gönülden edilen dualar asla karşılıksız kalmaz.\nZamanı geldiğinde öyle bir çiçek açar ki ömrün, beklediğin her ana değdiğini anlarsın.',
    theme: 'Sabır ve Dua',
  },
];

const ENGAGEMENT_QUESTIONS = [
  'Sizce gerçek aşk huzur mudur, yoksa tutku mu? Yorumlarda buluşalım 👇',
  'Ömürlük bir evlilikte en önemli şey sizce nedir: Saygı mı, sadakat mi? 💭',
  'Doğru insanı bulduğunuzda bunu ilk hangi hareketinden anlarsınız? 💍',
  'Bu satırlar kime gitsin isterdiniz? Sevdiğinizi veya dostunuzu etiketleyin ✨',
  'Sizce nasip kapısı ne zaman açılır? Yorumlarda paylaşın 🕊️',
  'Gözlerin içine bakınca huzur bulduğunuz biri var mı hayatınızda? ❤️',
  'Hayırlı bir yuva kurmak isteyen herkese bir dua bırakalım mı? 🤲',
  'Aşk sabretmeyi bilmek midir? Düşüncelerinizi merak ediyoruz 💬',
];

const CTA_OPTIONS = [
  '💍 Ciddi ve güvenilir bir yuva kurmak, kalbinize denk bir eş adayıyla tanışmak için profildeki linke tıklayın.',
  '📲 Hayat arkadaşınızı bulabileceğiniz en güvenilir evlilik platformu: Profilimizdeki bağlantıdan hemen katılın.',
  '✨ Yuva kurmak niyetinde olan temiz kalpli insanlarla tanışmak için profildeki uygulamamızı ziyaret edin.',
  '❤️ Evlilik yolunda ciddi adımlar atmak için Evlilik İlanları ailesine katılın. Link profilimizde!',
  '🌹 Doğru insanla doğru zamanda karşılaşmak için profilimizdeki bağlantıya göz atın.',
];

const HASHTAG_POOLS = [
  ['#evlilik', '#evlilikilanlari', '#ciddiilişki', '#reels', '#keşfet'],
  ['#aşk', '#huzur', '#sevgi', '#edebiyat', '#şiirsokakta', '#keşfetteyiz'],
  ['#yuva', '#hayırlıeş', '#nasip', '#dualarımız', '#reelsinstagram'],
  ['#romantik', '#mutluluk', '#birliktegüzel', '#hayatarkadaşım', '#evlilikteklifi'],
  ['#ciddidüşünenler', '#evliliksitesi', '#gönüldaşı', '#sevdasözleri', '#reelsviral'],
];

export class RomanticCaptionGenerator {
  /**
   * Tamamen benzersiz, zengin ve spam filtrelerine takılmayan aşk şiiri/cümlesi üretir
   */
  static generateCaption(options?: RomanticCaptionOptions): { caption: string; hashtags: string[] } {
    // 1. Rastgele bir şiir / söz seç
    const quoteIndex = Math.floor(Math.random() * POEMS_AND_QUOTES.length);
    const selected = POEMS_AND_QUOTES[quoteIndex];

    // 2. Rastgele bir etkileşim sorusu seç
    const questionIndex = Math.floor(Math.random() * ENGAGEMENT_QUESTIONS.length);
    const selectedQuestion = ENGAGEMENT_QUESTIONS[questionIndex];

    // 3. Rastgele bir CTA seç (isteğe bağlı)
    const ctaIndex = Math.floor(Math.random() * CTA_OPTIONS.length);
    const selectedCta = options?.includeCta !== false ? CTA_OPTIONS[ctaIndex] : '';

    // 4. Farklı havuzlardan dinamik hashtagler seç ve karıştır
    const basePool = HASHTAG_POOLS[Math.floor(Math.random() * HASHTAG_POOLS.length)];
    const extraPool = HASHTAG_POOLS[(Math.floor(Math.random() * HASHTAG_POOLS.length) + 1) % HASHTAG_POOLS.length];
    const combinedHashtags = Array.from(new Set([...basePool, ...extraPool.slice(0, 3)]));

    // Kategoriye özel hashtag ekle
    if (options?.category) {
      const cleanCat = options.category.replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ]/g, '');
      if (cleanCat) combinedHashtags.push(`#${cleanCat}`);
    }

    // 5. Birleştir: Şiir/Söz + Yazar/Tema + Etkileşim Sorusu + CTA
    const authorLine = selected.author !== 'Gönülden Sözler' ? `— ${selected.author}` : '✨';
    
    let fullText = `${selected.text}\n${authorLine}\n\n`;
    fullText += `${selectedQuestion}\n\n`;
    if (selectedCta) {
      fullText += `${selectedCta}\n`;
    }

    return {
      caption: fullText.trim(),
      hashtags: combinedHashtags,
    };
  }

  /**
   * Mevcut bir caption'ı kontrol eder; eğer boş, kısa veya kopya ise zenginleştirir
   */
  static enrichCaptionIfNeeded(existingCaption?: string, existingHashtags?: string[]): { caption: string; hashtags: string[] } {
    const isTooShortOrEmpty = !existingCaption || existingCaption.trim().length < 30;
    const isGenericDefault = existingCaption?.includes('Nasip bazen sakin bir sahil') || existingCaption?.includes('Otomatik oluşturulan video');

    if (isTooShortOrEmpty || isGenericDefault) {
      return this.generateCaption();
    }

    // Mevcut caption iyiyse onu koru, ama boş hashtag varsa zenginleştir
    const hashtags = existingHashtags && existingHashtags.length >= 3
      ? existingHashtags
      : ['#evlilik', '#ciddiilişki', '#evlilikilanlari', '#reels', '#keşfet', '#huzur'];

    return {
      caption: existingCaption.trim(),
      hashtags,
    };
  }
}
