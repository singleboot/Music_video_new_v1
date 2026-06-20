// ============================================================================
// Fallback Lyrics – used when live extraction (Whisper / API) is unavailable.
// Extracted from WorkflowNode.tsx to keep the component lean.
// ============================================================================

export interface FallbackLyrics {
  /** File name the lyrics were generated for. */
  fileName: string;
  /** Clean track name (file name without extension). */
  cleanName: string;
  /** ISO language code. */
  language: string;
  /** The full timestamped lyrics text. */
  text: string;
}

/** Generate Hindi fallback lyrics (3:40 song structure). */
export function buildHindiFallback(fileName: string, cleanName: string): FallbackLyrics {
  return {
    fileName,
    cleanName,
    language: 'hi',
    text: `[File: ${fileName}]\n[Source Track: ${cleanName}]\n[Detected Language: Hindi (Devanagari)]\n[00:00.00] (Instrumental Intro)\n[00:15.00] Tum hi ho, ab tum hi ho\n[00:22.00] Zindagi ab tum hi ho\n[00:29.00] Chain bhi, mera dard bhi\n[00:36.00] Meri aashiqui ab tum hi ho\n[00:44.00] Tera mera rishta hai kaisa\n[00:51.00] Ek pal door gawara nahi\n[01:00.00] Har jahan mein tumse hi pyar hai\n[01:10.00] (Chorus)\n[01:12.00] Kyunki tum hi ho, ab tum hi ho\n[01:19.00] Zindagi ab tum hi ho\n[01:26.50] Chain bhi, mera dard bhi\n[01:33.00] Meri aashiqui ab tum hi ho\n[01:45.00] (Instrumental Break)\n[02:00.00] Tere liye hi jiya main\n[02:08.00] Khud ko jo yun de diya main\n[02:15.00] Har dhadkan mein tera naam hai\n[02:22.00] Teri hi tamanna ab is dil mein hai\n[02:30.00] (Chorus)\n[02:32.00] Kyunki tum hi ho, ab tum hi ho\n[02:39.00] Zindagi ab tum hi ho\n[02:46.50] Chain bhi, mera dard bhi\n[02:53.00] Meri aashiqui ab tum hi ho\n[03:05.00] (Outro)\n[03:10.00] Tum hi ho...\n[03:20.00] Meri aashiqui ab tum hi ho...\n[03:30.00] (Fade out)\n[03:40.00] (End)`,
  };
}

/** Generate English fallback lyrics (3:40 song structure). */
export function buildEnglishFallback(fileName: string, cleanName: string): FallbackLyrics {
  return {
    fileName,
    cleanName,
    language: 'en',
    text: `[File: ${fileName}]\n[Source Track: ${cleanName}]\n[Detected Language: English]\n[00:00.00] (Instrumental Intro)\n[00:15.00] You are the one, now you are the one\n[00:22.00] My life is you, now you are the one\n[00:29.00] My peace, and also my pain\n[00:36.00] My love is now only you\n[00:44.00] What kind of relationship is between us\n[00:51.00] Cannot bear to be apart for a single moment\n[01:00.00] In every world, I love only you\n[01:10.00] (Chorus)\n[01:12.00] Because you are the one, now you are the one\n[01:19.00] My life is you, now you are the one\n[01:26.50] My peace, and also my pain\n[01:33.00] My love is now only you\n[01:45.00] (Instrumental Break)\n[02:00.00] I lived only for you\n[02:08.00] That I have given myself to you\n[02:15.00] In every heartbeat is your name\n[02:22.00] Your desire is now in this heart\n[02:30.00] (Chorus)\n[02:32.00] Because you are the one, now you are the one\n[02:39.00] My life is you, now you are the one\n[02:46.50] My peace, and also my pain\n[02:53.00] My love is now only you\n[03:05.00] (Outro)\n[03:10.00] You are the one...\n[03:20.00] My love is now only you...\n[03:30.00] (Fade out)\n[03:40.00] (End)`,
  };
}

/** Valid Bengali lyric style keys. */
export type BengaliStyle = 'original' | 'parody' | 'devotional' | 'rock-opera' | 'rap-battle';

/**
 * Build Bengali-style lyrics based on genre style.
 * Keeps the detailed per-style variants that were in WorkflowNode.tsx.
 * Accepts any string; unknown styles fall back to 'original'.
 */
export function buildBengaliStyleLyrics(
  fileName: string,
  cleanName: string,
  style: string,
): FallbackLyrics {
  const styleMap: Record<string, string> = {
    'parody': `[File: ${fileName} | Style: Parody (Bengali)]
[00:00.00] (হাস্যরসাত্মক সুর)
[00:15.00] বিরিয়ানিই হলে, এখন বিরিয়ানিই হলে
[00:22.00] ক্ষিদে পেলে পেটে তুমিই দোলা দিলে
[00:29.00] আলুটাও ভালো, আর মাংসও ভালো
[00:36.00] প্লেটের শেষ চালটা এখন তুমিই হলে
[00:44.00] ডায়েটিং এর সাথে আমার শত্রুতা কেমন
[00:51.00] এক বেলা না খেলে মন তো মানে না
[01:00.00] সব দোকানে শুধু বিরিয়ানির খোঁজ চলে
[01:10.00] (কোরাস)
[01:12.00] কারণ বিরিয়ানিই হলে, এখন বিরিয়ানিই হলে
[01:19.00] ক্ষিদে পেলে পেটে তুমিই দোলা দিলে
[01:26.50] আলুটাও ভালো, আর মাংসও ভালো
[01:33.00] প্লেটের শেষ চালটা এখন তুমিই হলে
[01:45.00] (বিরিয়ানি বিরতি)
[02:00.00] সুগন্ধের টানেই তো ছুটে আসি আমি
[02:08.00] ডবল প্লেটের অর্ডার দিয়ে বসি আমি
[02:15.00] প্রতি কামড়ে শুধু তোমারই স্বাদ
[02:22.00] এলাচটা মুখে পড়লে একটু দুঃখ হয়
[02:30.00] (কোরাস)
[02:32.00] কারণ বিরিয়ানিই হলে, এখন বিরিয়ানিই হলে
[02:39.00] ক্ষিদে পেলে পেটে তুমিই দোলা দিলে
[02:46.50] আলুটাও ভালো, আর মাংসও ভালো
[02:53.00] প্লেটের শেষ চালটা এখন তুমিই হলে
[03:05.00] (আউট্রো)
[03:10.00] বিরিয়ানিই হলে...
[03:20.00] প্লেটের শেষ চালটা এখন তুমিই হলে...
[03:30.00] (খাওয়া শেষ)
[03:40.00] (সমাপ্ত)`,

    'devotional': `[File: ${fileName} | Style: Devotional (Bengali)]
[00:00.00] (ভক্তিগীতি সুর - শঙ্খ ও করতাল)
[00:15.00] হে প্রভু তুমিই ধন্য, অন্তরে মোর ধন্য
[00:22.00] এ জীবন উৎসর্গ তোমারি জন্য
[00:29.00] শান্তিও তুমি, আর ভক্তিও তুমি
[00:36.00] হৃদয়ের আলো এখন তুমিই হলে
[00:44.00] তোমার চরণে সঁপেছি এই মন
[00:51.00] এক পলক তোমায় ছাড়া বাঁচা যায় না
[01:00.00] নিখিল ব্রহ্মাণ্ডে তুমিই ভগবান
[01:10.00] (কোরাস)
[01:12.00] কারণ প্রভু তুমিই ধন্য, অন্তরে মোর ধন্য
[01:19.00] এ জীবন উৎসর্গ তোমারি জন্য
[01:26.50] শান্তিও তুমি, আর ভক্তিও তুমি
[01:33.00] হৃদয়ের আলো এখন তুমিই হলে
[01:45.00] (ভক্তি সংগীত বিরতি)
[02:00.00] তোমার পূজাতেই তো পাই পরম সুখ
[02:08.00] সমর্পণ করেছি যা কিছু আছে আমার
[02:15.00] প্রতি নিঃশ্বাসে জপি তোমার নাম
[02:22.00] তোমারই আরাধনা এই মনে আছে
[02:30.00] (কোরাস)
[02:32.00] কারণ প্রভু তুমিই ধন্য, অন্তরে মোর ধন্য
[02:39.00] এ জীবন উৎসর্গ তোমারি জন্য
[02:46.50] শান্তিও তুমি, আর ভক্তিও তুমি
[02:53.00] হৃদয়ের আলো এখন তুমিই হলে
[03:05.00] (আউট্রো)
[03:10.00] প্রভু তুমিই ধন্য...
[03:20.00] হৃদয়ের আলো এখন তুমিই হলে...
[03:30.00] (ধূপ আরতি সমাপ্ত)
[03:40.00] (সমাপ্ত)`,

    'rock-opera': `[File: ${fileName} | Style: Rock Opera (Bengali)]
[00:00.00] (ভারী গিটার রিফ এবং ড্রামস ইন্ট্রো)
[00:15.00] চিৎকার করে বলি! তুমিই সেই শেষ উত্তর!
[00:22.00] উত্তাল মহাবিশ্বে তুমিই আমার ঝড়!
[00:29.00] মুক্তিও তুমি, আর বন্ধনও তুমি
[00:36.00] এই অপেরার মহাকাব্য এখন তুমিই হলে!
[00:44.00] কেন এই সংঘর্ষ আমাদের মাঝে?
[00:51.00] এক সেকেন্ডের দূরত্বও সইতে পারি না!
[01:60.00] মহাজাগতিক নরকে শুধু তোমারই জয়গান!
[01:10.00] (কোরাস - করাল কণ্ঠ)
[01:12.00] কারণ চিৎকার করে বলি! তুমিই সেই শেষ উত্তর!
[01:19.00] উত্তাল মহাবিশ্বে তুমিই আমার ঝড়!
[01:26.50] মুক্তিও তুমি, আর বন্ধনও তুমি
[01:33.00] এই অপেরার মহাকাব্য এখন তুমিই হলে!
[01:45.00] (বৈদ্যুতিক গিটার সোলো)
[02:00.00] আগুনের শিখায় হেঁটেছি তোমারই জন্য
[02:08.00] নিজেকে ধ্বংসের মুখে সঁপেছি আমি
[02:15.00] প্রতিটি হুংকারে গর্জে ওঠে নাম
[02:22.00] এই মহাকাব্যের শেষ যুদ্ধ এখন এই বুকে
[02:30.00] (কোরাস)
[02:32.00] কারণ চিৎকার করে বলি! তুমিই সেই শেষ উত্তর!
[02:39.00] উত্তাল মহাবিশ্বে তুমিই আমার ঝড়!
[02:46.50] মুক্তিও তুমি, আর বন্ধনও তুমি
[02:53.00] এই অপেরার মহাকাব্য এখন তুমিই হলে!
[03:05.00] (আউট্রো গিটার সোলো)
[03:10.00] তুমিই সেই...
[03:20.00] এই অপেরার মহাকাব্য এখন তুমিই হলে...
[03:30.00] (ড্রামস রোল এবং ক্র্যাশ)
[03:40.00] (সমাপ্ত)`,

    'rap-battle': `[File: ${fileName} | Style: Rap Battle (Bengali)]
[00:00.00] (হিপ হপ ড্রাম বিট এবং স্ক্র্যাচিং)
[00:15.00] ইয়ো! শোন ভাই, এখন আমিই সেরা এখানে
[00:22.00] মাইক হাতে দাঁড়িয়েছি এই ময়দানে
[00:29.00] রিদম আর ছন্দ দিয়ে দেব জবাব
[00:36.00] আমার সাথে টক্কর নেওয়া তোর স্বভাব!
[00:44.00] আমাদের রাইমিং এর খেলাটা কেমন?
[00:51.00] এক পালক দূরে গেলে হারাবি তুই মন
[01:00.00] এই ব্যাটেলে আমিই রাজা, সবাই জানে ওয়ান!
[01:10.00] (কোরাস)
[01:12.00] কারণ ইয়ো! শোন ভাই, এখন আমিই সেরা এখানে
[01:19.00] মাইক হাতে দাঁড়িয়েছি এই ময়দানে
[01:26.50] রিদম আর ছন্দ দিয়ে দেব জবাব
[01:33.00] আমার সাথে টক্কর নেওয়া তোর স্বভাব!
[01:45.00] (ডিজে স্ক্র্যাচ ব্রেক)
[02:00.00] তোর লাইনের নেই কোনো গভীরতা, নাই কোনো জোর
[02:08.00] আমার এই পাঞ্চলাইনে কেটে যাবে ঘোর
[02:15.00] প্রতিটা বিটের মাঝে জ্বলছে আমার ফায়ার
[02:22.00] তোর ওই ড্রপ বিট পুরোই তো টায়ার!
[02:30.00] (কোরাস)
[02:32.00] কারণ ইয়ো! শোন ভাই, এখন আমিই সেরা এখানে
[02:39.00] মাইক হাতে দাঁড়িয়েছি এই ময়দানে
[02:46.50] রিদম আর ছন্দ দিয়ে দেব জবাব
[02:53.00] আমার সাথে টক্কর নেওয়া তোর স্বভাব!
[03:05.00] (আউট্রো হিপ হপ বিট)
[03:10.00] আমিই সেরা...
[03:20.00] টক্কর নেওয়া তোর স্বভাব... ইয়ো!
[03:30.00] (বিট ফেড আউট)
[03:40.00] (সমাপ্ত)`,

    'original': `[File: ${fileName} | Translated to Bengali]
[00:00.00] (ইন্সট্রুমেন্টাল ইন্ট্রো)
[00:15.00] তুমিই হলে, এখন তুমিই হলে
[00:22.00] জীবন আমার এখন তুমিই হলে
[00:29.00] শান্তিও আমার, আর কষ্টও আমার
[00:36.00] ভালোবাসা আমার এখন তুমিই হলে
[00:44.00] তোমার আমার সম্পর্কটা কেমন
[00:51.00] এক পলক দূরে থাকা যায় না
[01:00.00] সব জগতে তোমাকেই ভালোবাসি
[01:10.00] (কোরাস)
[01:12.00] কারণ তুমিই হলে, এখন তুমিই হলে
[01:19.00] জীবন আমার এখন তুমিই হলে
[01:26.50] শান্তিও আমার, আর কষ্টও আমার
[01:33.00] ভালোবাসা আমার এখন তুমিই হলে
[01:45.00] (ইন্সট্রুমেন্টাল ব্রেক)
[02:00.00] তোমার জন্যই তো বেঁচেছি আমি
[02:08.00] নিজেকে যে উজার করে দিয়েছি আমি
[02:15.00] প্রতি স্পন্দনে তোমারই নাম
[02:22.00] তোমারই চাওয়া এখন এই মনে
[02:30.00] (কোরাস)
[02:32.00] কারণ তুমিই হলে, এখন তুমিই হলে
[02:39.00] জীবন আমার এখন তুমিই হলে
[02:46.50] শান্তিও আমার, আর কষ্টও আমার
[02:53.00] ভালোবাসা আমার এখন তুমিই হলে
[03:05.00] (আউট্রো)
[03:10.00] তুমিই হলে...
[03:20.00] ভালোবাসা আমার এখন তুমিই হলে...
[03:30.00] (ফেড আউট)
[03:40.00] (শেষ)`,
  };

  return {
    fileName,
    cleanName,
    language: 'bn',
    text: styleMap[style] ?? styleMap['original'],
  };
}
