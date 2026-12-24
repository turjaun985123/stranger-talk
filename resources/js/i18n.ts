/**
 * StrangerTalk UI strings (English + Bangla).
 *
 * Only interface text lives here — chat messages are never translated, and
 * server error messages are shown exactly as the server returns them.
 * Missing keys fall back to English, then to the key itself.
 */

export type Language = 'en' | 'bn';

export type TranslateVars = Record<string, string | number>;

const en: Record<string, string> = {
    'meta.title': 'StrangerTalk — anonymous stranger chat',
    tagline: 'A stranger, a conversation, no strings.',
    'counts.online': '{count} online',

    'mode.heading': 'Choose your mode',
    'mode.body': 'Two separate pools. You only meet people who chose the same mode as you.',
    'mode.world': 'World',
    'mode.worldHint': "You'll only meet people who also chose World.",
    'mode.bangladesh': 'Bangladesh',
    'mode.bangladeshHint': "You'll only meet people who also chose Bangladesh.",
    'mode.noTracking': 'Mode is your choice only — we never check your location or IP address.',

    'profile.gender': 'Gender',
    'profile.age': 'Age',
    'profile.notSet': 'Not set',
    'gender.female': 'Female',
    'gender.male': 'Male',
    'gender.nonbinary': 'Non-binary',
    'gender.other': 'Other',
    'profile.ageMode': 'Show my age as',
    'ageMode.exact': 'Exact age',
    'ageMode.range': 'Age range',
    'summary.age': 'age {age}',
    'error.storageSave': 'This browser would not save the profile (storage may be blocked or full).',
    'error.ageInvalid': 'Age must be a whole number between {min} and {max}, or left blank.',

    'interests.heading': 'Interests',
    'interests.placeholder': 'Add an interest, e.g. photography',
    'interests.inputLabel': 'New interest',
    'interests.add': 'Add',
    'interests.remove': 'Remove {tag}',
    'interests.share': 'Share my interests',
    'interests.shareOn':
        'On: we prefer strangers who share an interest, and your partner sees only the interests you have in common.',
    'interests.shareOff': 'Off: your interests are never sent to the server, and matching ignores them.',
    'interests.errorLength': 'Interests must be 2–24 characters.',
    'interests.errorMax': 'You can add at most {max} interests.',
    'interests.errorDuplicate': 'That interest is already added.',
    'preset.music': 'Music',
    'preset.movies': 'Movies',
    'preset.books': 'Books',
    'preset.travel': 'Travel',
    'preset.gaming': 'Gaming',
    'preset.football': 'Football',
    'preset.cooking': 'Cooking',
    'preset.tech': 'Tech',
    'partner.commonInterests': 'You both like',

    'filters.gender': 'I want to talk to',
    'filters.anyone': 'Anyone',
    'filters.minAge': 'Youngest age',
    'filters.maxAge': 'Oldest age',
    'filters.note':
        'A specific filter only matches strangers who chose to show that detail — hidden details never match a specific filter. Filters are remembered in this browser.',
    'error.filterAges': 'Both ages must be whole numbers between {min} and {max}.',
    'error.filterOrder': 'The youngest age cannot be higher than the oldest age.',

    'start.finding': 'Finding a stranger…',

    'settings.heading': 'Settings',
    'settings.theme': 'Theme',
    'settings.dark': 'Dark',
    'settings.light': 'Light',
    'settings.alerts': 'Match sound & vibration',
    'settings.alertsHint': 'A short beep and vibration when a stranger connects.',
    'settings.clearAll': 'Clear all my browser data',
    'settings.clearAllHint':
        'Removes your saved profile, filters, interests, mode, settings, the 18+ confirmation, and the anonymous browser id from this browser.',
    'settings.clearYes': 'Yes, clear it all',
    'notice.allCleared': 'All StrangerTalk data in this browser has been cleared.',

    'chat.matched': 'Chatting with a stranger',
    'chat.ended': 'Chat ended',

    'lobby.headline': 'Talk to someone new.',
    'lobby.body': 'One tap and you are chatting. No name, no sign-up, and nothing is saved on our server.',

    'searching.alone': 'Nobody else is waiting here yet. Keep this tab open.',
    'searching.others': '{count} others waiting. Filters on either side may rule a match out.',
    'searching.switch': 'Switch to {mode} ({count} waiting)',
    'searching.relaxTitle': 'Taking a while? You could widen your filters:',
    'searching.relaxAge': 'Widen age to 18–99',
    'searching.relaxGender': 'Anyone for gender',
    'searching.cancel': 'Cancel search',
    'searching.cancelling': 'Cancelling…',
    'notice.searchCancelled': 'Search cancelled. You are back in the lobby.',
    'notice.noMatch': 'No stranger matched your filters this time. Widen them a little, or try again.',
    'notice.connectionClosed': 'The connection closed while searching. Please try again.',

    'ended.back': 'Back to lobby',
    'left.reported': 'This chat was ended after a report.',
    'left.timeout': 'The stranger went quiet for too long, so the chat ended.',
    'left.disconnected': 'The stranger disconnected.',
    'left.default': 'The stranger left the chat.',

    'system.connected': 'You are connected to a stranger. Say hello — and keep it kind.',
    'system.connectedNew': 'You are connected to a new stranger. Say hello — and keep it kind.',

    'composer.label': 'Message to the stranger',
    'composer.placeholder': 'Say something kind…',
    'composer.send': 'Send',
    'chat.youSaid': 'You said: ',
    'tools.largeText': 'Large text',
    'tools.save': 'Save chat',
    'tools.me': 'Me',
    'tools.latest': 'Latest messages',
    'tools.copy': 'Copy',
    'tools.careful': 'This may contain contact details or a link. Be careful.',
    'reply.button': 'Reply',
    'reply.to': 'Replying to',
    'reply.cancel': 'Cancel reply',
    'chat.strangerSaid': 'Stranger said: ',
    'chat.typing': 'Stranger is typing…',
    'chat.next': 'Next stranger',
    'chat.end': 'End chat',
    'chat.report': 'Report',
    'notice.chatEnded': 'Chat ended. Thanks for keeping it kind.',
    'notice.reported': 'Reported. The chat has ended — thank you for helping keep this place safe.',

    'icebreaker.button': 'Icebreaker',
    'icebreaker.cooldown': 'Icebreaker ({seconds}s)',
    'icebreaker.label': 'Icebreaker question',

    'emoji.grin': 'Insert grinning face',
    'emoji.joy': 'Insert laughing face',
    'emoji.heart': 'Insert heart',
    'emoji.thumbsUp': 'Insert thumbs up',
    'emoji.pray': 'Insert folded hands',
    'emoji.surprised': 'Insert surprised face',
    'emoji.sad': 'Insert sad face',
    'emoji.fire': 'Insert fire',
    'emoji.party': 'Insert party popper',
    'emoji.wave': 'Insert waving hand',

    'warning.heading': 'This looks like personal info',
    'warning.body':
        'Your message seems to contain an email, phone number, or social handle. Sharing it can identify you outside this chat. Send it anyway?',
    'warning.edit': 'Edit message',
    'warning.sendAnyway': 'Send anyway',

    'report.heading': 'Report this stranger?',
    'report.body':
        'Reporting ends this chat immediately. Use it for harassment, threats, or anyone you believe is under 18. Choose a reason:',
    'report.leftBody': 'They already left. You can still report them. Choose a reason:',
    'report.cancel': 'Cancel',
    'report.submit': 'Report',
    'report.reasonLabel': 'Reason',
    'report.reason.spam': 'Spam',
    'report.reason.harassment': 'Harassment or threats',
    'report.reason.sexual_content': 'Sexual content',
    'report.reason.underage_concern': 'I believe they are under 18',
    'report.reason.other': 'Something else',
    'report.confirm': 'Yes, report and end chat',
    'report.reporting': 'Reporting…',
    'report.keep': 'Keep chatting',

    'error.startFailed': 'Could not start searching. Please try again.',
    'error.actionFailed': 'That did not work. Please try again.',
    'error.sendFailed': 'Your message could not be sent. Please try again.',
    'error.network': 'Could not reach the server. Check your connection and try again.',
    'error.http': 'Something went wrong (HTTP {status}). Please try again.',

    'mode.label': 'Who can you meet?',
    'start.button': 'Start chatting',
    'start.adultButton': 'I am 18+, start chatting',
    'start.adultNote': 'For adults only. If you are under 18, please close this page.',
    'start.safety': 'Never share your name, phone number or social accounts.',
    'prefs.open': 'Preferences',
    'prefs.anyone': 'Anyone, any age',
    'prefs.ages': 'age {range}',
    'prefs.interestCount': 'interests: {count}',
    'prefs.meet': 'Who you want to meet',
    'prefs.about': 'About you',
    'prefs.aboutBody': 'Optional. Saved only in this browser.',
    'prefs.show': 'Show this to strangers',
    'prefs.showOff': 'Off: it is never sent to the server.',
    'prefs.showOn': 'On: your match sees it and can filter by it.',
    'prefs.save': 'Save',
    'prefs.reset': 'Reset all',
    'prefs.saved': 'Preferences saved in this browser.',
    'common.close': 'Close',
    'chat.reconnecting': 'Reconnecting…',
    'chat.partnerAway': 'The stranger lost connection. Waiting a moment…',
    'message.sending': 'sending',
    'message.seen': 'Seen',
    'message.failed': 'Not sent',
    'message.retry': 'Not sent. Tap to retry',
    'error.blocked': 'You were reported several times. Try again in 30 minutes.',
    'settings.install': 'Install app',
    'settings.installIos': 'To install: tap Share, then "Add to Home Screen".',
    'settings.open': 'Settings',
    'chat.stranger': 'Stranger',
    'chat.hidden': 'Details not shared',
    'chat.sayHi': 'Say hi 👋',
    'chat.sayHiText': 'Hi 👋',
    'chat.escHint': 'Press Esc twice for the next stranger',
    'chat.escArmed': 'Press Esc again to skip',
    'chat.emoji': 'Emoji',
    'searching.short': 'Searching in {mode}',
    'ended.short': 'Find someone new',
    'chat.nextShort': 'Next',
};

const bn: Record<string, string> = {
    'meta.title': 'StrangerTalk — অপরিচিতের সঙ্গে বেনামি চ্যাট',
    tagline: 'একজন অপরিচিত মানুষ, একটি কথোপকথন, কোনো বাঁধন নয়।',
    'counts.online': '{count} জন অনলাইনে',

    'mode.heading': 'আপনার মোড বেছে নিন',
    'mode.body': 'দুটি আলাদা পুল। আপনি শুধু তাঁদের সঙ্গেই দেখা পাবেন যাঁরা আপনার মতোই একই মোড বেছে নিয়েছেন।',
    'mode.world': 'বিশ্ব',
    'mode.worldHint': 'আপনি শুধু তাঁদের সঙ্গেই দেখা পাবেন যাঁরাও World বেছে নিয়েছেন।',
    'mode.bangladesh': 'বাংলাদেশ',
    'mode.bangladeshHint': 'আপনি শুধু তাঁদের সঙ্গেই দেখা পাবেন যাঁরাও Bangladesh বেছে নিয়েছেন।',
    'mode.noTracking': 'মোড শুধুই আপনার পছন্দ — আমরা কখনোই আপনার অবস্থান বা IP ঠিকানা যাচাই করি না।',

    'profile.gender': 'লিঙ্গ',
    'profile.age': 'বয়স',
    'profile.notSet': 'দেওয়া হয়নি',
    'gender.female': 'নারী',
    'gender.male': 'পুরুষ',
    'gender.nonbinary': 'নন-বাইনারি',
    'gender.other': 'অন্যান্য',
    'profile.ageMode': 'আমার বয়স যেভাবে দেখানো হবে',
    'ageMode.exact': 'সঠিক বয়স',
    'ageMode.range': 'বয়সের পরিসর',
    'summary.age': 'বয়স {age}',
    'error.storageSave': 'এই ব্রাউজার প্রোফাইলটি সংরক্ষণ করতে পারেনি (স্টোরেজ বন্ধ বা পূর্ণ থাকতে পারে)।',
    'error.ageInvalid': 'বয়স {min} থেকে {max}-এর মধ্যে একটি পূর্ণ সংখ্যা হতে হবে, অথবা খালি রাখুন।',

    'interests.heading': 'আগ্রহ',
    'interests.placeholder': 'একটি আগ্রহ যোগ করুন, যেমন photography',
    'interests.inputLabel': 'নতুন আগ্রহ',
    'interests.add': 'যোগ করুন',
    'interests.remove': '{tag} সরান',
    'interests.share': 'আমার আগ্রহ শেয়ার করুন',
    'interests.shareOn':
        'চালু: আমরা একই আগ্রহের অপরিচিতদের অগ্রাধিকার দিই, এবং আপনার সঙ্গী শুধু আপনাদের মিল থাকা আগ্রহগুলোই দেখতে পাবেন।',
    'interests.shareOff': 'বন্ধ: আপনার আগ্রহ সার্ভারে কখনোই পাঠানো হয় না, এবং ম্যাচিংয়ে এগুলো বিবেচনা করা হয় না।',
    'interests.errorLength': 'আগ্রহ 2–24 অক্ষরের মধ্যে হতে হবে।',
    'interests.errorMax': 'আপনি সর্বোচ্চ {max}টি আগ্রহ যোগ করতে পারবেন।',
    'interests.errorDuplicate': 'এই আগ্রহটি ইতিমধ্যে যোগ করা হয়েছে।',
    'preset.music': 'সংগীত',
    'preset.movies': 'সিনেমা',
    'preset.books': 'বই',
    'preset.travel': 'ভ্রমণ',
    'preset.gaming': 'গেমিং',
    'preset.football': 'ফুটবল',
    'preset.cooking': 'রান্না',
    'preset.tech': 'প্রযুক্তি',
    'partner.commonInterests': 'আপনাদের দুজনেরই পছন্দ',

    'filters.gender': 'আমি কথা বলতে চাই',
    'filters.anyone': 'যে কেউ',
    'filters.minAge': 'সর্বনিম্ন বয়স',
    'filters.maxAge': 'সর্বোচ্চ বয়স',
    'filters.note':
        'নির্দিষ্ট ফিল্টার শুধু সেই অপরিচিতদের সঙ্গেই মেলে যারা ওই তথ্য দেখাতে রাজি হয়েছেন — লুকানো তথ্য কখনোই নির্দিষ্ট ফিল্টারের সঙ্গে মেলে না। ফিল্টার এই ব্রাউজারে মনে রাখা হয়।',
    'error.filterAges': 'দুটি বয়সই {min} থেকে {max}-এর মধ্যে পূর্ণ সংখ্যা হতে হবে।',
    'error.filterOrder': 'সর্বনিম্ন বয়স সর্বোচ্চ বয়সের চেয়ে বেশি হতে পারে না।',

    'start.finding': 'অপরিচিতকে খোঁজা হচ্ছে…',

    'settings.heading': 'সেটিংস',
    'settings.theme': 'থিম',
    'settings.dark': 'ডার্ক',
    'settings.light': 'লাইট',
    'settings.alerts': 'ম্যাচ হলে শব্দ ও কম্পন',
    'settings.alertsHint': 'অপরিচিত কেউ যুক্ত হলে ছোট্ট একটি শব্দ ও কম্পন হবে।',
    'settings.clearAll': 'আমার সব ব্রাউজার ডেটা মুছুন',
    'settings.clearAllHint':
        'এই ব্রাউজার থেকে আপনার সংরক্ষিত প্রোফাইল, ফিল্টার, আগ্রহ, মোড, সেটিংস, 18+ নিশ্চিতকরণ এবং বেনামি ব্রাউজার আইডি মুছে ফেলবে।',
    'settings.clearYes': 'হ্যাঁ, সব মুছুন',
    'notice.allCleared': 'এই ব্রাউজারে StrangerTalk-এর সব ডেটা মুছে ফেলা হয়েছে।',

    'chat.matched': 'একজন অপরিচিতের সঙ্গে চ্যাট',
    'chat.ended': 'চ্যাট শেষ হয়েছে',

    'lobby.headline': 'নতুন কারো সাথে কথা বলুন।',
    'lobby.body': 'এক চাপেই চ্যাট শুরু। নাম বা সাইন-আপ লাগে না, আমাদের সার্ভারে কিছু জমা থাকে না।',

    'searching.alone': 'এখানে এখনও আর কেউ অপেক্ষা করছে না। ট্যাবটি খোলা রাখুন।',
    'searching.others': 'আরও {count} জন অপেক্ষায়। যে কোনো পক্ষের ফিল্টারে ম্যাচ আটকে যেতে পারে।',
    'searching.switch': '{mode}-এ যান ({count} জন অপেক্ষায়)',
    'searching.relaxTitle': 'সময় লাগছে? ফিল্টার কিছুটা শিথিল করতে পারেন:',
    'searching.relaxAge': 'বয়স 18–99 পর্যন্ত বাড়ান',
    'searching.relaxGender': 'লিঙ্গের ক্ষেত্রে যে কেউ',
    'searching.cancel': 'খোঁজা বাতিল করুন',
    'searching.cancelling': 'বাতিল করা হচ্ছে…',
    'notice.searchCancelled': 'খোঁজা বাতিল হয়েছে। আপনি লবিতে ফিরে এসেছেন।',
    'notice.noMatch': 'এবার আপনার ফিল্টারের সঙ্গে কোনো অপরিচিত মেলেনি। ফিল্টার কিছুটা শিথিল করুন, অথবা আবার চেষ্টা করুন।',
    'notice.connectionClosed': 'খোঁজার সময় সংযোগ বন্ধ হয়ে গেছে। অনুগ্রহ করে আবার চেষ্টা করুন।',

    'ended.back': 'লবিতে ফিরুন',
    'left.reported': 'রিপোর্টের পর এই চ্যাট শেষ করা হয়েছে।',
    'left.timeout': 'অপরিচিত অনেকক্ষণ নীরব ছিলেন, তাই চ্যাট শেষ হয়েছে।',
    'left.disconnected': 'অপরিচিতের সংযোগ বিচ্ছিন্ন হয়েছে।',
    'left.default': 'অপরিচিত চ্যাট ছেড়ে গেছেন।',

    'system.connected': 'আপনি একজন অপরিচিতের সঙ্গে যুক্ত হয়েছেন। হ্যালো বলুন — আর সদয় থাকুন।',
    'system.connectedNew': 'আপনি নতুন একজন অপরিচিতের সঙ্গে যুক্ত হয়েছেন। হ্যালো বলুন — আর সদয় থাকুন।',

    'composer.label': 'অপরিচিতকে বার্তা',
    'composer.placeholder': 'ভালো কিছু বলুন…',
    'composer.send': 'পাঠান',
    'chat.youSaid': 'আপনি বলেছেন: ',
    'tools.largeText': 'বড় লেখা',
    'tools.save': 'চ্যাট সেভ করুন',
    'tools.me': 'আমি',
    'tools.latest': 'নতুন মেসেজ',
    'tools.copy': 'কপি',
    'tools.careful': 'এতে যোগাযোগের তথ্য বা লিংক থাকতে পারে। সাবধান থাকুন।',
    'reply.button': 'উত্তর দিন',
    'reply.to': 'যার উত্তর দিচ্ছেন',
    'reply.cancel': 'উত্তর বাতিল',
    'chat.strangerSaid': 'অপরিচিত বলেছেন: ',
    'chat.typing': 'অপরিচিত লিখছেন…',
    'chat.next': 'পরের অপরিচিত',
    'chat.end': 'চ্যাট শেষ করুন',
    'chat.report': 'রিপোর্ট',
    'notice.chatEnded': 'চ্যাট শেষ হয়েছে। সদয় থাকার জন্য ধন্যবাদ।',
    'notice.reported': 'রিপোর্ট করা হয়েছে। চ্যাট শেষ — এই জায়গাটি নিরাপদ রাখতে সাহায্য করার জন্য ধন্যবাদ।',

    'icebreaker.button': 'আইসব্রেকার',
    'icebreaker.cooldown': 'আইসব্রেকার ({seconds}s)',
    'icebreaker.label': 'কথা শুরু করার প্রশ্ন',

    'emoji.grin': 'হাসিমুখ যোগ করুন',
    'emoji.joy': 'হাসিতে ফেটে পড়া মুখ যোগ করুন',
    'emoji.heart': 'হৃদয় যোগ করুন',
    'emoji.thumbsUp': 'থাম্বস আপ যোগ করুন',
    'emoji.pray': 'জোড়হাত যোগ করুন',
    'emoji.surprised': 'অবাক মুখ যোগ করুন',
    'emoji.sad': 'দুঃখী মুখ যোগ করুন',
    'emoji.fire': 'আগুন যোগ করুন',
    'emoji.party': 'পার্টি পপার যোগ করুন',
    'emoji.wave': 'হাত নাড়া যোগ করুন',

    'warning.heading': 'এটি ব্যক্তিগত তথ্য মনে হচ্ছে',
    'warning.body':
        'আপনার বার্তায় ইমেইল, ফোন নম্বর বা সোশ্যাল হ্যান্ডেল আছে বলে মনে হচ্ছে। এটি শেয়ার করলে এই চ্যাটের বাইরে আপনাকে চেনা যেতে পারে। তবুও পাঠাবেন?',
    'warning.edit': 'বার্তা সম্পাদনা করুন',
    'warning.sendAnyway': 'তবুও পাঠান',

    'report.heading': 'এই অপরিচিতকে রিপোর্ট করবেন?',
    'report.body':
        'রিপোর্ট করলে এই চ্যাট সঙ্গে সঙ্গে শেষ হয়ে যাবে। হয়রানি, হুমকি, অথবা যাঁর বয়স 18-এর কম বলে মনে হয় তাঁর ক্ষেত্রে এটি ব্যবহার করুন। একটি কারণ বেছে নিন:',
    'report.leftBody': 'তিনি চলে গেছেন। তবুও রিপোর্ট করতে পারেন। একটি কারণ বেছে নিন:',
    'report.cancel': 'বাতিল',
    'report.submit': 'রিপোর্ট করুন',
    'report.reasonLabel': 'কারণ',
    'report.reason.spam': 'স্প্যাম',
    'report.reason.harassment': 'হয়রানি বা হুমকি',
    'report.reason.sexual_content': 'যৌন বিষয়বস্তু',
    'report.reason.underage_concern': 'আমার ধারণা তাঁর বয়স 18-এর কম',
    'report.reason.other': 'অন্য কিছু',
    'report.confirm': 'হ্যাঁ, রিপোর্ট করে চ্যাট শেষ করুন',
    'report.reporting': 'রিপোর্ট করা হচ্ছে…',
    'report.keep': 'চ্যাট চালিয়ে যান',

    'error.startFailed': 'খোঁজা শুরু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    'error.actionFailed': 'কাজটি হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    'error.sendFailed': 'আপনার বার্তা পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    'error.network': 'সার্ভারে পৌঁছানো যায়নি। আপনার সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
    'error.http': 'কিছু একটা ভুল হয়েছে (HTTP {status})। অনুগ্রহ করে আবার চেষ্টা করুন।',

    'mode.label': 'কাদের সাথে দেখা হবে?',
    'start.button': 'চ্যাট শুরু করুন',
    'start.adultButton': 'আমার বয়স 18+, চ্যাট শুরু করুন',
    'start.adultNote': 'শুধু প্রাপ্তবয়স্কদের জন্য। বয়স 18-এর কম হলে এই পেজ বন্ধ করুন।',
    'start.safety': 'নিজের নাম, ফোন নম্বর বা সোশ্যাল অ্যাকাউন্ট কখনো দেবেন না।',
    'prefs.open': 'পছন্দসমূহ',
    'prefs.anyone': 'যে কেউ, যেকোনো বয়স',
    'prefs.ages': 'বয়স {range}',
    'prefs.interestCount': 'আগ্রহ: {count}',
    'prefs.meet': 'কার সাথে কথা বলতে চান',
    'prefs.about': 'আপনার সম্পর্কে',
    'prefs.aboutBody': 'ঐচ্ছিক। শুধু এই ব্রাউজারে থাকে।',
    'prefs.show': 'অপরিচিতদের এটি দেখান',
    'prefs.showOff': 'বন্ধ: এটি সার্ভারে পাঠানো হয় না।',
    'prefs.showOn': 'চালু: আপনার সঙ্গী এটি দেখবেন ও ফিল্টার করতে পারবেন।',
    'prefs.save': 'সংরক্ষণ করুন',
    'prefs.reset': 'সব রিসেট',
    'prefs.saved': 'পছন্দগুলো এই ব্রাউজারে সংরক্ষিত হয়েছে।',
    'common.close': 'বন্ধ করুন',
    'chat.reconnecting': 'আবার সংযোগ করা হচ্ছে…',
    'chat.partnerAway': 'অপরিচিতের সংযোগ চলে গেছে। একটু অপেক্ষা করা হচ্ছে…',
    'message.sending': 'পাঠানো হচ্ছে',
    'message.seen': 'দেখেছেন',
    'message.failed': 'যায়নি',
    'message.retry': 'যায়নি। আবার পাঠাতে চাপুন',
    'error.blocked': 'আপনার বিরুদ্ধে কয়েকবার রিপোর্ট হয়েছে। ৩০ মিনিট পরে আবার চেষ্টা করুন।',
    'settings.install': 'অ্যাপ ইনস্টল করুন',
    'settings.installIos': 'ইনস্টল করতে: Share চাপুন, তারপর "Add to Home Screen"।',
    'settings.open': 'সেটিংস',
    'chat.stranger': 'অপরিচিত',
    'chat.hidden': 'তথ্য শেয়ার করা হয়নি',
    'chat.sayHi': 'হাই বলুন 👋',
    'chat.sayHiText': 'হাই 👋',
    'chat.escHint': 'পরের জনের জন্য দুবার Esc চাপুন',
    'chat.escArmed': 'বাদ দিতে আবার Esc চাপুন',
    'chat.emoji': 'ইমোজি',
    'searching.short': '{mode}-এ খোঁজা হচ্ছে',
    'ended.short': 'নতুন কাউকে খুঁজুন',
    'chat.nextShort': 'পরের',
};

const dictionaries: Record<Language, Record<string, string>> = { en, bn };

export function translate(language: Language, key: string, vars?: TranslateVars): string {
    const template = dictionaries[language][key] ?? en[key] ?? key;
    if (!vars) {
        return template;
    }
    return template.replace(/\{(\w+)\}/g, (match, name: string) =>
        vars[name] === undefined ? match : String(vars[name]),
    );
}

/**
 * Bangla icebreaker prompts, keyed by the server's prompt id. The server
 * sends the English prompt text; in Bangla UI we show the matching Bangla
 * question for prompt-1 … prompt-16 and fall back to the server text for
 * any other id. Each entry is the Bangla translation of the server's
 * English prompt with the same id (src/chat/store.rs ICEBREAKERS), so both
 * sides of a chat always see the same question. Keep the two lists in
 * sync; only ever append new prompts.
 */
const icebreakerBn: Record<string, string> = {
    'prompt-1': 'সম্প্রতি কোন ছোট্ট জিনিসটি আপনাকে হাসিয়েছে?',
    'prompt-2': 'এক মুহূর্তে একটি দক্ষতা শিখে ফেলতে পারলে কোনটি শিখতেন?',
    'prompt-3': 'সম্প্রতি খাওয়া সবচেয়ে ভালো খাবার কোনটি?',
    'prompt-4': 'সমুদ্রসৈকতে ছুটি, নাকি পাহাড়ে ভ্রমণ — কোনটি বেছে নেবেন?',
    'prompt-5': 'কোন গানটি শুনতে আপনার কখনো বিরক্তি লাগে না?',
    'prompt-6': 'কোনো পরিকল্পনা ছাড়া একটা ফাঁকা বিকেল পেলে কীভাবে কাটাবেন?',
    'prompt-7': 'এ বছর শেখা সবচেয়ে মজার জিনিস কোনটি?',
    'prompt-8': 'দিন শুরু করতে কফি, চা, নাকি অন্য কিছু?',
    'prompt-9': 'কোন সিনেমা বা অনুষ্ঠান আপনি আবারও খুশিমনে দেখবেন?',
    'prompt-10': 'আগামীকালই কোনো শহরে যেতে পারলে কোথায় যাবেন?',
    'prompt-11': 'কোন শখটি আপনি একদিন চেষ্টা করে দেখতে চান?',
    'prompt-12': 'সূর্যোদয় নাকি সূর্যাস্ত — কোনটি বেশি পছন্দ, আর কেন?',
    'prompt-13': 'কোনো অপরিচিত মানুষ আপনার জন্য সবচেয়ে সদয় কাজটি কী করেছে?',
    'prompt-14': 'প্রাণীরা কথা বলতে পারলে কার সঙ্গে আড্ডা সবচেয়ে মজার হতো?',
    'prompt-15': 'কোন ছোট্ট আনন্দটি সবার অন্তত একবার উপভোগ করা উচিত বলে মনে করেন?',
    'prompt-16': 'মহাকাশে ঘুরতে যাবেন, নাকি গভীর সমুদ্রে?',
};

export function icebreakerText(language: Language, promptId: string | null, serverPrompt: string): string {
    if (language === 'bn' && promptId !== null && icebreakerBn[promptId]) {
        return icebreakerBn[promptId];
    }
    return serverPrompt;
}
