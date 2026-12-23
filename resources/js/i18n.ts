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
    'chip.adults': '18+ only',
    'chip.noAccount': 'No account',
    'chip.noHistory': 'No chat history',
    'counts.online': '{count} online',
    'counts.waiting': '{count} waiting',

    'adult.heading': 'Adults only',
    'adult.confirmed':
        'You confirmed you are 18 or older. We remember that only for this browser session — never on the server.',
    'adult.body':
        '{name} pairs you with anonymous adults for text chat. You must be 18 or older to use it. No sign-up, no name, no profile on our server.',
    'adult.enter': 'I am 18 or older — enter',
    'adult.under': 'If you are under 18, please close this page.',

    'profile.heading': 'Your profile',
    'profile.optional': '(optional)',
    'profile.shown': 'Shown: {summary}',
    'profile.body':
        'Saved only in this browser, never on our server. Anything you keep hidden is never sent to the server at all.',
    'profile.gender': 'Gender',
    'profile.age': 'Age',
    'profile.notSet': 'Not set',
    'gender.female': 'Female',
    'gender.male': 'Male',
    'gender.nonbinary': 'Non-binary',
    'gender.other': 'Other',
    'profile.showGender': 'Show my gender',
    'profile.showGenderHint': 'Strangers see it only while this is on.',
    'profile.ageMode': 'Show my age as',
    'ageMode.exact': 'Exact age',
    'ageMode.range': 'Age range',
    'ageMode.hidden': 'Hidden',
    'ageMode.exactHint': 'Strangers see your exact age.',
    'ageMode.rangeHint': 'Strangers see a range like 25–29, never your exact age.',
    'ageMode.hiddenHint': 'Your age is never sent to the server.',
    'summary.genderHidden': 'gender hidden',
    'summary.age': 'age {age}',
    'summary.ageRange': 'age {range}',
    'summary.ageHidden': 'age hidden',
    'profile.save': 'Save in this browser',
    'profile.saved': 'Saved in this browser',
    'profile.clear': 'Clear saved profile',
    'notice.profileSaved': 'Profile saved in this browser only. It is never stored on our server.',
    'notice.profileCleared': 'Saved profile cleared from this browser.',
    'error.storageSave': 'This browser would not save the profile (storage may be blocked or full).',
    'error.ageInvalid': 'Age must be a whole number between {min} and {max}, or left blank.',

    'interests.heading': 'Interests',
    'interests.body': 'Add up to 5 interests. They live only in this browser.',
    'interests.placeholder': 'Add an interest, e.g. photography',
    'interests.inputLabel': 'New interest',
    'interests.add': 'Add',
    'interests.presets': 'Popular:',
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

    'filters.heading': 'Who you meet',
    'filters.gender': 'I want to talk to',
    'filters.anyone': 'Anyone',
    'filters.minAge': 'Youngest age',
    'filters.maxAge': 'Oldest age',
    'filters.note':
        'A specific filter only matches strangers who chose to show that detail — hidden details never match a specific filter. Filters are remembered in this browser.',
    'filters.clear': 'Clear filters',
    'error.filterAges': 'Both ages must be whole numbers between {min} and {max}.',
    'error.filterOrder': 'The youngest age cannot be higher than the oldest age.',
    'notice.filtersCleared': 'Filters cleared — anyone aged 18 to 99 can match with you.',

    'start.heading': 'Start chatting',
    'start.find': 'Find a stranger',
    'start.finding': 'Finding a stranger…',
    'start.mutual': 'Matching is mutual: your filters and theirs must both fit.',
    'start.confirmFirst': 'Confirm you are 18 or older to unlock matching.',
    'safety.title': 'Stay safe:',
    'safety.body':
        'never share your name, address, phone, socials, or anything personal. There are no photos or files here — just text. You can leave or report at any moment.',

    'settings.heading': 'Settings',
    'settings.theme': 'Theme',
    'settings.dark': 'Dark',
    'settings.light': 'Light',
    'settings.language': 'Language',
    'settings.alerts': 'Match sound & vibration',
    'settings.alertsHint': 'A short beep and vibration when a stranger connects.',
    'settings.clearAll': 'Clear all my browser data',
    'settings.clearAllHint':
        'Removes your saved profile, filters, interests, settings, and the 18+ confirmation from this browser.',
    'settings.clearConfirm': 'Clear everything saved in this browser?',
    'settings.clearYes': 'Yes, clear it all',
    'settings.cancel': 'Cancel',
    'notice.allCleared': 'All StrangerTalk data in this browser has been cleared.',

    'chat.lobby': 'The lobby',
    'chat.searching': 'Searching…',
    'chat.matched': 'Chatting with a stranger',
    'chat.ended': 'Chat ended',
    'partner.about': 'About this stranger',
    'partner.gender': 'Gender: {value}',
    'partner.age': 'Age: {value}',
    'partner.notShared': 'Not shared',

    'lobby.headline': 'Someone out there is awake, too.',
    'lobby.body':
        'Set what strangers may see (or nothing at all), choose who you would like to meet, and we will pair you with one anonymous adult. When either of you leaves, it is gone — no names, no history.',
    'lobby.step1.title': 'Confirm 18+',
    'lobby.step1.text': 'One tap, remembered only for this session.',
    'lobby.step2.title': 'Choose your terms',
    'lobby.step2.text': 'Show a detail, hide it, or filter who you meet.',
    'lobby.step3.title': 'Talk, then vanish',
    'lobby.step3.text': 'Next, end, or report whenever you like.',

    'searching.heading': 'Looking for your stranger…',
    'searching.body':
        'We only match when both sides fit each other’s filters. This can take a moment — narrower filters take longer.',
    'searching.relaxTitle': 'Taking a while? You could widen your filters:',
    'searching.relaxAge': 'Widen age to 18–99',
    'searching.relaxGender': 'Anyone for gender',
    'searching.cancel': 'Cancel search',
    'searching.cancelling': 'Cancelling…',
    'notice.searchCancelled': 'Search cancelled. You are back in the lobby.',
    'notice.relaxedAge': 'Age filter widened to 18–99. Still searching…',
    'notice.relaxedGender': 'Gender filter set to anyone. Still searching…',
    'notice.noMatch': 'No stranger matched your filters this time. Widen them a little, or try again.',
    'notice.connectionClosed': 'The connection closed while searching. Please try again.',

    'ended.heading': 'That conversation has ended.',
    'ended.body': 'Nothing was saved. Meet someone new, or head back to the lobby to adjust your profile and filters.',
    'ended.findNew': 'Find a new stranger',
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
    'composer.hint': 'Enter sends · Shift+Enter for a new line · Links stay plain text and are never clickable.',
    'composer.chars': '{count} of {max} characters used',
    'chat.youSaid': 'You said: ',
    'chat.strangerSaid': 'Stranger said: ',
    'chat.typing': 'Stranger is typing…',
    'chat.next': 'Next stranger',
    'chat.nexting': 'Finding next…',
    'chat.end': 'End chat',
    'chat.ending': 'Ending…',
    'chat.report': 'Report',
    'chat.safety':
        'Don’t share personal info. No photos or files — text only. Leave or report anytime; nothing here is saved to an account.',
    'notice.chatEnded': 'Chat ended. Thanks for keeping it kind.',
    'notice.reported': 'Reported. The chat has ended — thank you for helping keep this place safe.',

    'icebreaker.button': 'Icebreaker',
    'icebreaker.cooldown': 'Icebreaker ({seconds}s)',
    'icebreaker.label': 'Icebreaker question',
    'icebreaker.hint': 'Get a question to start the conversation',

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
    'report.reasonLabel': 'Reason',
    'report.reason.spam': 'Spam',
    'report.reason.harassment': 'Harassment or threats',
    'report.reason.sexual_content': 'Sexual content',
    'report.reason.underage_concern': 'I believe they are under 18',
    'report.reason.other': 'Something else',
    'report.confirm': 'Yes, report and end chat',
    'report.reporting': 'Reporting…',
    'report.keep': 'Keep chatting',

    'error.fixFields': 'Please fix the highlighted fields before searching.',
    'error.confirmAdult': 'Please confirm you are 18 or older first.',
    'error.startFailed': 'Could not start searching. Please try again.',
    'error.actionFailed': 'That did not work. Please try again.',
    'error.sendFailed': 'Your message could not be sent. Please try again.',
    'error.network': 'Could not reach the server. Check your connection and try again.',
    'error.http': 'Something went wrong (HTTP {status}). Please try again.',

    'footer.line': '{name} — anonymous text chat for adults. No accounts, no names, no chat history.',
    'footer.browser': 'Your profile, filters, interests, and settings live only in this browser.',
};

const bn: Record<string, string> = {
    'meta.title': 'StrangerTalk — অপরিচিতের সঙ্গে বেনামি চ্যাট',
    tagline: 'একজন অপরিচিত মানুষ, একটি কথোপকথন, কোনো বাঁধন নয়।',
    'chip.adults': 'শুধু 18+',
    'chip.noAccount': 'অ্যাকাউন্ট নেই',
    'chip.noHistory': 'চ্যাটের ইতিহাস থাকে না',
    'counts.online': '{count} জন অনলাইনে',
    'counts.waiting': '{count} জন অপেক্ষা করছেন',

    'adult.heading': 'শুধু প্রাপ্তবয়স্কদের জন্য',
    'adult.confirmed':
        'আপনি নিশ্চিত করেছেন যে আপনার বয়স 18 বা তার বেশি। এটি শুধু এই ব্রাউজার সেশনেই মনে রাখা হয় — সার্ভারে কখনোই নয়।',
    'adult.body':
        '{name} আপনাকে অপরিচিত প্রাপ্তবয়স্কদের সঙ্গে টেক্সট চ্যাটে জুড়ে দেয়। ব্যবহার করতে আপনার বয়স 18 বা তার বেশি হতে হবে। কোনো সাইন-আপ নেই, নাম নেই, আমাদের সার্ভারে কোনো প্রোফাইল নেই।',
    'adult.enter': 'আমার বয়স 18 বা তার বেশি — প্রবেশ করুন',
    'adult.under': 'আপনার বয়স 18-এর কম হলে অনুগ্রহ করে এই পেজটি বন্ধ করুন।',

    'profile.heading': 'আপনার প্রোফাইল',
    'profile.optional': '(ঐচ্ছিক)',
    'profile.shown': 'দেখানো হচ্ছে: {summary}',
    'profile.body': 'শুধু এই ব্রাউজারেই সংরক্ষিত থাকে, আমাদের সার্ভারে কখনোই নয়। যা লুকিয়ে রাখবেন, তা সার্ভারে পাঠানোই হয় না।',
    'profile.gender': 'লিঙ্গ',
    'profile.age': 'বয়স',
    'profile.notSet': 'দেওয়া হয়নি',
    'gender.female': 'নারী',
    'gender.male': 'পুরুষ',
    'gender.nonbinary': 'নন-বাইনারি',
    'gender.other': 'অন্যান্য',
    'profile.showGender': 'আমার লিঙ্গ দেখান',
    'profile.showGenderHint': 'এটি চালু থাকলেই অপরিচিতরা দেখতে পাবেন।',
    'profile.ageMode': 'আমার বয়স যেভাবে দেখানো হবে',
    'ageMode.exact': 'সঠিক বয়স',
    'ageMode.range': 'বয়সের পরিসর',
    'ageMode.hidden': 'লুকানো',
    'ageMode.exactHint': 'অপরিচিতরা আপনার সঠিক বয়স দেখতে পাবেন।',
    'ageMode.rangeHint': 'অপরিচিতরা 25–29-এর মতো একটি পরিসর দেখতে পাবেন, সঠিক বয়স কখনোই নয়।',
    'ageMode.hiddenHint': 'আপনার বয়স সার্ভারে কখনোই পাঠানো হয় না।',
    'summary.genderHidden': 'লিঙ্গ লুকানো',
    'summary.age': 'বয়স {age}',
    'summary.ageRange': 'বয়স {range}',
    'summary.ageHidden': 'বয়স লুকানো',
    'profile.save': 'এই ব্রাউজারে সংরক্ষণ করুন',
    'profile.saved': 'এই ব্রাউজারে সংরক্ষিত হয়েছে',
    'profile.clear': 'সংরক্ষিত প্রোফাইল মুছুন',
    'notice.profileSaved': 'প্রোফাইল শুধু এই ব্রাউজারেই সংরক্ষিত হয়েছে। এটি আমাদের সার্ভারে কখনোই রাখা হয় না।',
    'notice.profileCleared': 'সংরক্ষিত প্রোফাইল এই ব্রাউজার থেকে মুছে ফেলা হয়েছে।',
    'error.storageSave': 'এই ব্রাউজার প্রোফাইলটি সংরক্ষণ করতে পারেনি (স্টোরেজ বন্ধ বা পূর্ণ থাকতে পারে)।',
    'error.ageInvalid': 'বয়স {min} থেকে {max}-এর মধ্যে একটি পূর্ণ সংখ্যা হতে হবে, অথবা খালি রাখুন।',

    'interests.heading': 'আগ্রহ',
    'interests.body': 'সর্বোচ্চ 5টি আগ্রহ যোগ করুন। এগুলো শুধু এই ব্রাউজারেই থাকে।',
    'interests.placeholder': 'একটি আগ্রহ যোগ করুন, যেমন photography',
    'interests.inputLabel': 'নতুন আগ্রহ',
    'interests.add': 'যোগ করুন',
    'interests.presets': 'জনপ্রিয়:',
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

    'filters.heading': 'কার সঙ্গে দেখা হবে',
    'filters.gender': 'আমি কথা বলতে চাই',
    'filters.anyone': 'যে কেউ',
    'filters.minAge': 'সর্বনিম্ন বয়স',
    'filters.maxAge': 'সর্বোচ্চ বয়স',
    'filters.note':
        'নির্দিষ্ট ফিল্টার শুধু সেই অপরিচিতদের সঙ্গেই মেলে যারা ওই তথ্য দেখাতে রাজি হয়েছেন — লুকানো তথ্য কখনোই নির্দিষ্ট ফিল্টারের সঙ্গে মেলে না। ফিল্টার এই ব্রাউজারে মনে রাখা হয়।',
    'filters.clear': 'ফিল্টার মুছুন',
    'error.filterAges': 'দুটি বয়সই {min} থেকে {max}-এর মধ্যে পূর্ণ সংখ্যা হতে হবে।',
    'error.filterOrder': 'সর্বনিম্ন বয়স সর্বোচ্চ বয়সের চেয়ে বেশি হতে পারে না।',
    'notice.filtersCleared': 'ফিল্টার মুছে ফেলা হয়েছে — 18 থেকে 99 বছর বয়সী যে কেউ আপনার সঙ্গে মিলতে পারবেন।',

    'start.heading': 'চ্যাট শুরু করুন',
    'start.find': 'একজন অপরিচিতকে খুঁজুন',
    'start.finding': 'অপরিচিতকে খোঁজা হচ্ছে…',
    'start.mutual': 'ম্যাচিং পারস্পরিক: আপনার ও তাঁর — দুজনের ফিল্টারই মিলতে হবে।',
    'start.confirmFirst': 'ম্যাচিং চালু করতে নিশ্চিত করুন যে আপনার বয়স 18 বা তার বেশি।',
    'safety.title': 'নিরাপদ থাকুন:',
    'safety.body':
        'কখনোই আপনার নাম, ঠিকানা, ফোন, সোশ্যাল মিডিয়া বা ব্যক্তিগত কিছু শেয়ার করবেন না। এখানে ছবি বা ফাইল নেই — শুধু টেক্সট। যেকোনো মুহূর্তে চলে যেতে বা রিপোর্ট করতে পারবেন।',

    'settings.heading': 'সেটিংস',
    'settings.theme': 'থিম',
    'settings.dark': 'ডার্ক',
    'settings.light': 'লাইট',
    'settings.language': 'ভাষা',
    'settings.alerts': 'ম্যাচ হলে শব্দ ও কম্পন',
    'settings.alertsHint': 'অপরিচিত কেউ যুক্ত হলে ছোট্ট একটি শব্দ ও কম্পন হবে।',
    'settings.clearAll': 'আমার সব ব্রাউজার ডেটা মুছুন',
    'settings.clearAllHint': 'এই ব্রাউজার থেকে আপনার সংরক্ষিত প্রোফাইল, ফিল্টার, আগ্রহ, সেটিংস এবং 18+ নিশ্চিতকরণ মুছে ফেলবে।',
    'settings.clearConfirm': 'এই ব্রাউজারে সংরক্ষিত সবকিছু মুছে ফেলবেন?',
    'settings.clearYes': 'হ্যাঁ, সব মুছুন',
    'settings.cancel': 'বাতিল',
    'notice.allCleared': 'এই ব্রাউজারে StrangerTalk-এর সব ডেটা মুছে ফেলা হয়েছে।',

    'chat.lobby': 'লবি',
    'chat.searching': 'খোঁজা হচ্ছে…',
    'chat.matched': 'একজন অপরিচিতের সঙ্গে চ্যাট',
    'chat.ended': 'চ্যাট শেষ হয়েছে',
    'partner.about': 'এই অপরিচিত সম্পর্কে',
    'partner.gender': 'লিঙ্গ: {value}',
    'partner.age': 'বয়স: {value}',
    'partner.notShared': 'শেয়ার করা হয়নি',

    'lobby.headline': 'বাইরে কোথাও কেউ একজন জেগে আছেন।',
    'lobby.body':
        'অপরিচিতরা কী দেখতে পাবেন তা ঠিক করুন (বা কিছুই নয়), কার সঙ্গে দেখা করতে চান বেছে নিন, আর আমরা আপনাকে একজন বেনামি প্রাপ্তবয়স্কের সঙ্গে জুড়ে দেব। যেকোনো একজন চলে গেলেই সব শেষ — কোনো নাম নেই, ইতিহাস নেই।',
    'lobby.step1.title': '18+ নিশ্চিত করুন',
    'lobby.step1.text': 'একটি ট্যাপ, শুধু এই সেশনের জন্যই মনে রাখা হয়।',
    'lobby.step2.title': 'আপনার শর্ত বেছে নিন',
    'lobby.step2.text': 'কোনো তথ্য দেখান, লুকান, অথবা কার সঙ্গে দেখা হবে তা ফিল্টার করুন।',
    'lobby.step3.title': 'কথা বলুন, তারপর মিলিয়ে যান',
    'lobby.step3.text': 'যখন খুশি পরের জন, শেষ, বা রিপোর্ট করুন।',

    'searching.heading': 'আপনার অপরিচিতকে খোঁজা হচ্ছে…',
    'searching.body':
        'দুজনের ফিল্টার পরস্পরের সঙ্গে মিললেই আমরা ম্যাচ করি। কিছুটা সময় লাগতে পারে — ফিল্টার যত সংকীর্ণ, অপেক্ষা তত বেশি।',
    'searching.relaxTitle': 'সময় লাগছে? ফিল্টার কিছুটা শিথিল করতে পারেন:',
    'searching.relaxAge': 'বয়স 18–99 পর্যন্ত বাড়ান',
    'searching.relaxGender': 'লিঙ্গের ক্ষেত্রে যে কেউ',
    'searching.cancel': 'খোঁজা বাতিল করুন',
    'searching.cancelling': 'বাতিল করা হচ্ছে…',
    'notice.searchCancelled': 'খোঁজা বাতিল হয়েছে। আপনি লবিতে ফিরে এসেছেন।',
    'notice.relaxedAge': 'বয়সের ফিল্টার 18–99 পর্যন্ত বাড়ানো হয়েছে। এখনো খোঁজা হচ্ছে…',
    'notice.relaxedGender': 'লিঙ্গের ফিল্টার “যে কেউ” করা হয়েছে। এখনো খোঁজা হচ্ছে…',
    'notice.noMatch': 'এবার আপনার ফিল্টারের সঙ্গে কোনো অপরিচিত মেলেনি। ফিল্টার কিছুটা শিথিল করুন, অথবা আবার চেষ্টা করুন।',
    'notice.connectionClosed': 'খোঁজার সময় সংযোগ বন্ধ হয়ে গেছে। অনুগ্রহ করে আবার চেষ্টা করুন।',

    'ended.heading': 'সেই কথোপকথন শেষ হয়েছে।',
    'ended.body': 'কিছুই সংরক্ষিত হয়নি। নতুন কারো সঙ্গে দেখা করুন, অথবা প্রোফাইল ও ফিল্টার বদলাতে লবিতে ফিরুন।',
    'ended.findNew': 'নতুন একজন অপরিচিতকে খুঁজুন',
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
    'composer.hint': 'Enter চাপলে পাঠানো হয় · Shift+Enter নতুন লাইন · লিংক সাধারণ টেক্সটই থাকে, ক্লিক করা যায় না।',
    'composer.chars': '{max} অক্ষরের মধ্যে {count}টি ব্যবহৃত',
    'chat.youSaid': 'আপনি বলেছেন: ',
    'chat.strangerSaid': 'অপরিচিত বলেছেন: ',
    'chat.typing': 'অপরিচিত লিখছেন…',
    'chat.next': 'পরের অপরিচিত',
    'chat.nexting': 'পরের জনকে খোঁজা হচ্ছে…',
    'chat.end': 'চ্যাট শেষ করুন',
    'chat.ending': 'শেষ করা হচ্ছে…',
    'chat.report': 'রিপোর্ট',
    'chat.safety':
        'ব্যক্তিগত তথ্য শেয়ার করবেন না। ছবি বা ফাইল নেই — শুধু টেক্সট। যেকোনো সময় চলে যান বা রিপোর্ট করুন; এখানে কিছুই কোনো অ্যাকাউন্টে সংরক্ষিত হয় না।',
    'notice.chatEnded': 'চ্যাট শেষ হয়েছে। সদয় থাকার জন্য ধন্যবাদ।',
    'notice.reported': 'রিপোর্ট করা হয়েছে। চ্যাট শেষ — এই জায়গাটি নিরাপদ রাখতে সাহায্য করার জন্য ধন্যবাদ।',

    'icebreaker.button': 'আইসব্রেকার',
    'icebreaker.cooldown': 'আইসব্রেকার ({seconds}s)',
    'icebreaker.label': 'কথা শুরু করার প্রশ্ন',
    'icebreaker.hint': 'কথোপকথন শুরু করার জন্য একটি প্রশ্ন নিন',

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
    'report.reasonLabel': 'কারণ',
    'report.reason.spam': 'স্প্যাম',
    'report.reason.harassment': 'হয়রানি বা হুমকি',
    'report.reason.sexual_content': 'যৌন বিষয়বস্তু',
    'report.reason.underage_concern': 'আমার ধারণা তাঁর বয়স 18-এর কম',
    'report.reason.other': 'অন্য কিছু',
    'report.confirm': 'হ্যাঁ, রিপোর্ট করে চ্যাট শেষ করুন',
    'report.reporting': 'রিপোর্ট করা হচ্ছে…',
    'report.keep': 'চ্যাট চালিয়ে যান',

    'error.fixFields': 'খোঁজার আগে চিহ্নিত ঘরগুলো ঠিক করুন।',
    'error.confirmAdult': 'আগে নিশ্চিত করুন যে আপনার বয়স 18 বা তার বেশি।',
    'error.startFailed': 'খোঁজা শুরু করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    'error.actionFailed': 'কাজটি হয়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    'error.sendFailed': 'আপনার বার্তা পাঠানো যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
    'error.network': 'সার্ভারে পৌঁছানো যায়নি। আপনার সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।',
    'error.http': 'কিছু একটা ভুল হয়েছে (HTTP {status})। অনুগ্রহ করে আবার চেষ্টা করুন।',

    'footer.line': '{name} — প্রাপ্তবয়স্কদের জন্য বেনামি টেক্সট চ্যাট। অ্যাকাউন্ট নেই, নাম নেই, চ্যাটের ইতিহাস নেই।',
    'footer.browser': 'আপনার প্রোফাইল, ফিল্টার, আগ্রহ ও সেটিংস শুধু এই ব্রাউজারেই থাকে।',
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
