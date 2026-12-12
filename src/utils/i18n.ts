import type { AppLanguage } from '../types';

export interface Dictionary {
  appName: string;
  brandTagline: string;
  inboxTitle: string;
  switchUserBtn: string;
  profileSectionTitle: string;
  displayNameLabel: string;
  handleLabel: string;
  bioLabel: string;
  bioPlaceholder: string;
  avatarLabel: string;
  uploadAvatarBtn: string;
  changeAvatarBtn: string;
  removeAvatarBtn: string;
  avatarError: string;
  saveProfileBtn: string;
  profileSavedLabel: string;
  typingPlaceholder: string;
  sendBtn: string;
  liveTypingRemote: string;
  onlineCount: string;
  exportLetter: string;
  optionsTitle: string;
  settingsGroupAppearance: string;
  settingsGroupPaper: string;
  settingsGroupSounds: string;
  settingsGroupConversation: string;
  themeLabel: string;
  themeClassic: string;
  themeFarahPink: string;
  lampLabel: string;
  lampCozy: string;
  lampDesk: string;
  lampDaylight: string;
  paperLabel: string;
  paperKraft: string;
  paperCream: string;
  paperObsidian: string;
  inkLabel: string;
  inkCarbon: string;
  inkCobalt: string;
  inkCrimson: string;
  soundLabel: string;
  soundProfileLabel: string;
  soundOlympia: string;
  soundIvory: string;
  soundBrass: string;
  testSoundBtn: string;
  liveStreamLabel: string;
  readReceiptsLabel: string;
  readReceiptsPrivacyHint: string;
  readReceiptSeen: string;
  languageLabel: string;
  on: string;
  off: string;
  disabledLabel: string;
  close: string;
  installApp: string;
  installIOS: string;
  iosTitle: string;
  iosStep1: string;
  iosStep2: string;
  offlineBanner: string;
  emptySheetHint: string;
  emptyDeskTitle: string;
  emptyDeskSubtitle: string;
  openSearchBtn: string;
  searchHandlePlaceholder: string;
  searchBtn: string;
  searchingLabel: string;
  startCorrespondence: string;
  userNotFound: string;
  selfSearchNotice: string;
  invalidHandleError: string;
  handleTakenError: string;
  noConversationsYet: string;
  cancel: string;
  backToSheets: string;
  openSheets: string;
  googleSignIn: string;
  googleSignOut: string;
  signInFailed: string;
  signInUnauthorizedDomain: string;
  signInPopupBlocked: string;
  signInCancelled: string;
  chooseUsernameTitle: string;
  chooseUsernameSubtitle: string;
  handleFormatHint: string;
  continueBtn: string;
  savingBtn: string;
  feedbackTitle: string;
  feedbackPlaceholder: string;
  feedbackSendBtn: string;
  feedbackSendingBtn: string;
  feedbackSuccess: string;
  feedbackError: string;
  feedbackNewBtn: string;
  adminFeedbackTitle: string;
  adminFeedbackEmpty: string;
  adminFeedbackDelete: string;
  unverifiedEmailNotice: string;
  notesTitle: string;
  notesSubtitle: string;
  notesBadge: string;
  emptyNotesHint: string;
  welcomeWriteNoteTitle: string;
  welcomeWriteNoteDesc: string;
  welcomeFindPersonTitle: string;
  welcomeFindPersonDesc: string;
  welcomeRecentTitle: string;
  homeBtn: string;
  homeDeskLabel: string;
  unreadMessagesLabel: string;
  deleteMessageLabel: string;
  deleteBothNoticeTitle: string;
  deleteBothNoticeBody: string;
  deleteBothConfirmBtn: string;
  deleteConversationBtn: string;
  deleteConversationTitle: string;
  deleteConversationBody: string;
  deleteConversationConfirmBtn: string;
  inviteLinkLabel: string;
  copyInviteLinkBtn: string;
  inviteLinkCopied: string;
  inviteBannerPrefix: string;
  inviteBannerAction: string;
  inviteSelfNotice: string;
  inviteNotFoundNotice: string;
  deleteAccountBtn: string;
  deleteAccountHint: string;
  deleteAccountTitle: string;
  deleteAccountBody: string;
  deleteAccountConfirmWordLabel: string;
  deleteAccountConfirmBtn: string;
  deletingAccountBtn: string;
  deleteAccountReauthCancelled: string;
  deleteAccountPopupBlocked: string;
  deleteAccountFailed: string;
  deleteAccountSuccessNotice: string;
  betaNoticeTitle: string;
  betaNoticeBody: string;
  betaNoticeAckBtn: string;
  betaNoticeFeedbackBtn: string;
  updateNoticeBadge: string;
  updateNoticeTitle: string;
  updateNoticeSubtitle: string;
  updateNoticeItems: string[];
  updateNoticeAckBtn: string;
  updateNoticeSettingsBtn: string;
  notificationsLabel: string;
  notificationsEnableBtn: string;
  notificationsBlockedLabel: string;
  notificationsHintDefault: string;
  notificationsHintGranted: string;
  notificationsHintDenied: string;
  notificationsHintUnsupported: string;
  notificationsNewLetterFrom: string;
  notificationsNewLetterBodyFallback: string;
  caretMoveLeft: string;
  caretMoveRight: string;
  caretWordLeft: string;
  caretWordRight: string;
  draftLabel: string;
  replyMessageLabel: string;
  replyingToLabel: string;
  cancelReplyLabel: string;
  jumpToQuotedLabel: string;
  photoAttachBtn: string;
  photoRemoveBtn: string;
  photoCaptionPlaceholder: string;
  photoProcessingLabel: string;
  photoSendingLabel: string;
  photoError: string;
  photoPreviewLabel: string;
  photoDecryptingLabel: string;
  photoLoadErrorLabel: string;
  photoRetryLabel: string;
  photoShakeHint: string;
  photoShakeTapHint: string;
  photoPrintingLabel: string;
  photoReplayLabel: string;
  photoZoomLabel: string;
  photoRevealLabel: string;
  photoRevealShake: string;
  photoRevealShakeDesc: string;
  photoRevealPrint: string;
  photoRevealPrintDesc: string;
  searchSheetBtn: string;
  searchPlaceholder: string;
  searchNoMatches: string;
  searchPrevMatch: string;
  searchNextMatch: string;
  searchOlderBtn: string;
  closeSearchLabel: string;
  likeMessageLabel: string;
  unlikeMessageLabel: string;
  loadOlderMessagesBtn: string;
  loadingOlderMessagesLabel: string;
  typingNowStatus: string;
  pinMessageLabel: string;
  unpinMessageLabel: string;
  pinFailedNotice: string;
  pinnedPaperLabel: string;
  jumpToPinnedLabel: string;
}

export const COPY: Record<AppLanguage, Dictionary> = {
  ar: {
    appName: 'Dear',
    brandTagline: 'طريقة أخرى للتواصل',
    inboxTitle: 'المراسلات',
    switchUserBtn: 'تعديل الملف',
    profileSectionTitle: 'تخصيص البروفايل',
    displayNameLabel: 'الاسم الظاهر',
    handleLabel: 'اليوزر (@username)',
    bioLabel: 'نبذة قصيرة',
    bioPlaceholder: 'سطر قصير يعبّر عنك (اختياري)...',
    avatarLabel: 'صورة البروفايل',
    uploadAvatarBtn: 'اختيار صورة',
    changeAvatarBtn: 'تغيير الصورة',
    removeAvatarBtn: 'إزالة',
    avatarError: 'تعذر معالجة الصورة، جرّب صورة أخرى.',
    saveProfileBtn: 'حفظ البروفايل',
    profileSavedLabel: 'تم حفظ البروفايل',
    typingPlaceholder: 'اكتب رسالتك هنا لتنطبع على الورقة...',
    sendBtn: 'طبع وإرسال',
    liveTypingRemote: 'يطبع الآن على الورقة...',
    onlineCount: 'متصل الآن',
    exportLetter: 'تصدير الورقة (.txt)',
    optionsTitle: 'إعدادات الآلة والإنارة',
    settingsGroupAppearance: 'المظهر',
    settingsGroupPaper: 'الورق',
    settingsGroupSounds: 'الأصوات',
    settingsGroupConversation: 'سلوك المحادثة',
    themeLabel: 'الثيم والمظهر',
    themeClassic: 'الأصل الكلاسيكي',
    themeFarahPink: "Farah's Pink World",
    lampLabel: 'وضع الإنارة',
    lampCozy: 'ضوء ليلي دافئ',
    lampDesk: 'مصباح مكتب',
    lampDaylight: 'إضاءة كاملة',
    paperLabel: 'خامة الورق',
    paperKraft: 'ورق ألياف',
    paperCream: 'ورق قطني عتيق',
    paperObsidian: 'ورق فحمي',
    inkLabel: 'شريط الحبر',
    inkCarbon: 'أسود كلاسيكي',
    inkCobalt: 'أزرق داكن',
    inkCrimson: 'أحمر كلاسيكي',
    soundLabel: 'صوت الآلة الكاتبة',
    soundProfileLabel: 'نغمة المفاتيح',
    soundOlympia: 'أولمبيا نقي',
    soundIvory: 'مفاتيح هادئة',
    soundBrass: 'نحاس كلاسيكي',
    testSoundBtn: 'جرّب الصوت',
    liveStreamLabel: 'إظهار حروفي لحظياً للطرف الآخر',
    readReceiptsLabel: 'إشعارات القراءة',
    readReceiptsPrivacyHint:
      'عند تعطيل هذا الخيار، لن يعرف الآخرون أنك قرأت رسائلهم، ولن تتمكن أنت أيضاً من معرفة ما إذا قرؤوا رسائلك.',
    readReceiptSeen: 'قُرئت',
    languageLabel: 'اللغة',
    on: 'مفعّل',
    off: 'صامت',
    disabledLabel: 'معطّل',
    close: 'إغلاق',
    installApp: 'تثبيت على الشاشة الرئيسية',
    installIOS: 'إضافة للشاشة الرئيسية (iOS)',
    iosTitle: 'إضافة التطبيق للشاشة الرئيسية',
    iosStep1: '١. اضغط على زر المشاركة (Share) في شريط Safari السفلي.',
    iosStep2: '٢. مرر للأسفل واختر "إضافة إلى الصفحة الرئيسية" (Add to Home Screen).',
    offlineBanner: 'وضع عدم الاتصال — يتم عرض المراسلات المحفوظة.',
    emptySheetHint: 'الورقة فارغة وجاهزة. ابدأ بالكتابة لتسمع النقرات وترى الضوء يتحرك معك.',
    emptyDeskTitle: 'ورقة المراسلة جاهزة',
    emptyDeskSubtitle: 'ابحث عن أي شخص عبر اليوزر الخاص به (@username) لبدء المراسلة.',
    openSearchBtn: 'البحث عن مستخدم',
    searchHandlePlaceholder: 'ابحث باليوزر (مثل farah)...',
    searchBtn: 'بحث',
    searchingLabel: 'جاري البحث...',
    startCorrespondence: 'بدء المراسلة',
    userNotFound: 'لم يتم العثور على حساب بهذا اليوزر.',
    selfSearchNotice: 'هذا هو اليوزر الخاص بك حالياً.',
    invalidHandleError: 'اليوزر يجب أن يكون من ٢ إلى ٢٤ حرفاً إنجليزياً أو أرقاماً أو (._-).',
    handleTakenError: 'هذا اليوزر مستخدم من شخص آخر، اختر يوزراً مختلفاً.',
    noConversationsYet: 'لا توجد مراسلات بعد. ابحث عن يوزر شخص بالأعلى لبدء أول رسالة.',
    cancel: 'إلغاء',
    backToSheets: 'المراسلات',
    openSheets: 'قائمة المراسلات',
    googleSignIn: 'تسجيل الدخول بحساب Google',
    googleSignOut: 'تسجيل الخروج',
    signInFailed: 'تعذر إتمام تسجيل الدخول. تأكد من السماح للنوافذ المنبثقة وحاول مجدداً.',
    signInUnauthorizedDomain: 'هذا النطاق غير مضاف في النطاقات المصرح بها لتسجيل الدخول:',
    signInPopupBlocked: 'تم حظر نافذة تسجيل الدخول المنبثقة. اسمح بالنوافذ المنبثقة ثم حاول مجدداً.',
    signInCancelled: 'تم إلغاء نافذة تسجيل الدخول قبل إتمامها.',
    chooseUsernameTitle: 'اختر اليوزر الخاص بك',
    chooseUsernameSubtitle: 'هذا اليوزر سيكون ثابتاً ليتمكن الآخرون من البحث عنك ومراسلتك.',
    handleFormatHint: 'حروف إنجليزية صغيرة، أرقام، أو ( . _ - ) بدون مسافات.',
    continueBtn: 'حفظ ودخول الورقة',
    savingBtn: 'جاري الحفظ...',
    feedbackTitle: 'الملاحظات والفيدباك',
    feedbackPlaceholder: 'اكتب رأيك، اقتراحك، أو أي ملاحظة لتحسين التجربة...',
    feedbackSendBtn: 'إرسال الملاحظة',
    feedbackSendingBtn: 'جاري الإرسال...',
    feedbackSuccess: 'شكراً لك! وصلت ملاحظتك وتم حفظها بنجاح.',
    feedbackError: 'تعذر إرسال الملاحظة، حاول مرة أخرى.',
    feedbackNewBtn: 'إرسال ملاحظة أخرى',
    adminFeedbackTitle: 'صندوق الملاحظات الواردة (خاص بك)',
    adminFeedbackEmpty: 'لا توجد ملاحظات مستلمة بعد.',
    adminFeedbackDelete: 'حذف',
    unverifiedEmailNotice: 'يجب استخدام حساب Google ببريد إلكتروني موثق للدخول.',
    notesTitle: 'الملاحظات',
    notesSubtitle: 'دفترك الخاص على الورق',
    notesBadge: 'خاص',
    emptyNotesHint: 'ورقة ملاحظاتك جاهزة. اكتب أفكارك هنا واضغط إرسال لحفظها.',
    welcomeWriteNoteTitle: 'كتابة ملاحظة',
    welcomeWriteNoteDesc: 'افتح دفترك الخاص وسجّل أفكارك بهدوء على الورق.',
    welcomeFindPersonTitle: 'ابحث عن شخص',
    welcomeFindPersonDesc: 'ابحث عن المعرف الخاص بشخصك و لا تنسى ان تبدأ الرسالة بكلمة Dear',
    welcomeRecentTitle: 'متابعة المراسلات',
    homeBtn: 'البداية',
    homeDeskLabel: 'العودة إلى البداية',
    unreadMessagesLabel: 'رسائل جديدة',
    deleteMessageLabel: 'حذف الرسالة',
    deleteBothNoticeTitle: 'حذف الرسالة من الطرفين',
    deleteBothNoticeBody:
      'تنبيه لمرة واحدة: عند حذف أي رسالة، سيتم حذفها نهائياً من ورقتك ومن ورقة الطرف الآخر أيضاً.',
    deleteBothConfirmBtn: 'حذف الرسالة للطرفين',
    deleteConversationBtn: 'حذف المحادثة',
    deleteConversationTitle: 'حذف المحادثة نهائياً',
    deleteConversationBody:
      'سيتم حذف هذه المحادثة وجميع رسائلها من الطرفين بشكل نهائي ولا يمكن التراجع.',
    deleteConversationConfirmBtn: 'نعم، احذف المحادثة',
    inviteLinkLabel: 'رابط دعوتك المباشر',
    copyInviteLinkBtn: 'نسخ رابط الدعوة',
    inviteLinkCopied: 'تم نسخ الرابط ✓',
    inviteBannerPrefix: 'دعوة مباشرة للمراسلة مع',
    inviteBannerAction: 'سجّل الدخول لفتح ورقة المراسلة بينكما تلقائياً.',
    inviteSelfNotice: 'هذا رابط دعوتك الشخصي — شاركه مع من تريد مراسلته.',
    inviteNotFoundNotice: 'لم يتم العثور على صاحب رابط الدعوة.',
    deleteAccountBtn: 'حذف الحساب نهائياً',
    deleteAccountHint: 'حذف ملفك، معرفك، ملاحظاتك، وجميع مراسلاتك نهائياً',
    deleteAccountTitle: 'حذف الحساب نهائياً',
    deleteAccountBody:
      'سيتم حذف حسابك، المعرف الخاص بك (@username)، ملاحظاتك الشخصية، وجميع المحادثات والرسائل نهائياً ولا يمكن التراجع عن ذلك.',
    deleteAccountConfirmWordLabel: 'للتأكيد، اكتب كلمة «حذف» أو «DELETE» أدناه:',
    deleteAccountConfirmBtn: 'نعم، احذف حسابي نهائياً',
    deletingAccountBtn: 'جاري حذف الحساب...',
    deleteAccountReauthCancelled: 'تم إلغاء تأكيد حساب Google، ولم يتم حذف حسابك.',
    deleteAccountPopupBlocked: 'تعذر فتح نافذة التأكيد من Google. اسمح بالنوافذ المنبثقة ثم حاول مجدداً.',
    deleteAccountFailed: 'تعذر إتمام حذف الحساب الآن. جرّب تسجيل الخروج ثم الدخول مجدداً والمحاولة مرة أخرى.',
    deleteAccountSuccessNotice: 'تم حذف حسابك وجميع بياناتك بنجاح.',
    betaNoticeTitle: 'نسخة تجريبية أولية',
    betaNoticeBody:
      'هذه نسخة تجريبية أولية من الموقع، وقد تختلف الواجهة وبعض الميزات في النسخة النهائية. يُرجى إخبارنا سواءً كانت لديك أفكار أو واجهتك مشاكل عن طريق صفحة المراجعة في الإعدادات.',
    betaNoticeAckBtn: 'فهمت، متابعة',
    betaNoticeFeedbackBtn: 'صفحة المراجعة',
    updateNoticeBadge: 'تحديث جديد',
    updateNoticeTitle: 'تحديث 0.5',
    updateNoticeSubtitle: 'أبرز الإضافات والتحسينات الجديدة في التطبيق:',
    updateNoticeItems: [
      'تمت إضافة مؤشر الكتابة الحية؛ أي يمكنك الآن معرفة أن الطرف الآخر يكتب في الوقت الفعلي.',
      'يمكنك الآن أيضاً تثبيت الرسائل داخل الملاحظة والمحادثات.',
      'تمت إضافة زر الإعجاب بالرسالة.',
      'يمكنك الآن البحث بسهولة عن ملاحظة أو رسالة عند فتح أيٍّ منهما.',
      'تمت إضافة تحسينات على الأداء.',
    ],
    updateNoticeAckBtn: 'فهمت، متابعة',
    updateNoticeSettingsBtn: 'فتح الإعدادات',
    notificationsLabel: 'إشعارات الرسائل الجديدة',
    notificationsEnableBtn: 'تفعيل الإشعارات',
    notificationsBlockedLabel: 'محظورة',
    notificationsHintDefault:
      'اسمح بالإشعارات لتصلك تنبيهات الرسائل الجديدة باسم المرسل ومحتوى الرسالة حتى عندما يكون التطبيق مغلقاً.',
    notificationsHintGranted:
      'التنبيهات مفعّلة: ستصلك إشعارات باسم المرسل ومحتوى الرسالة حتى عند إغلاق التطبيق.',
    notificationsHintDenied:
      'تم حظر الإشعارات من إعدادات المتصفح. اسمح بها للموقع من إعدادات المتصفح لتفعيلها.',
    notificationsHintUnsupported:
      'على آيفون: أضف التطبيق إلى الشاشة الرئيسية أولاً ثم افتحه من هناك لتفعيل إشعارات النظام.',
    notificationsNewLetterFrom: 'رسالة جديدة من',
    notificationsNewLetterBodyFallback: 'لديك رسالة جديدة',
    caretMoveLeft: 'تحريك المؤشر لليسار',
    caretMoveRight: 'تحريك المؤشر لليمين',
    caretWordLeft: 'كلمة لليسار',
    caretWordRight: 'كلمة لليمين',
    draftLabel: 'مسودة',
    replyMessageLabel: 'رد باقتباس',
    replyingToLabel: 'رد على',
    cancelReplyLabel: 'إلغاء الاقتباس',
    jumpToQuotedLabel: 'الانتقال إلى الرسالة المقتبسة',
    photoAttachBtn: 'إرفاق صورة بولارويد',
    photoRemoveBtn: 'إزالة الصورة',
    photoCaptionPlaceholder: 'أضف تعليقاً أسفل الصورة (اختياري)...',
    photoProcessingLabel: 'تجهيز الصورة وتشفيرها...',
    photoSendingLabel: 'جاري الإرسال...',
    photoError: 'تعذر تجهيز الصورة أو إرسالها، جرّب صورة أخرى.',
    photoPreviewLabel: '📷 صورة فورية',
    photoDecryptingLabel: 'جاري فك التشفير...',
    photoLoadErrorLabel: 'تعذر فتح الصورة',
    photoRetryLabel: 'إعادة المحاولة',
    photoShakeHint: 'حرّك الجهاز أو مرّر إصبعك على الصورة لتظهر',
    photoShakeTapHint: 'اضغط أو مرّر إصبعك لتوضيح الصورة',
    photoPrintingLabel: 'تُطبع الصورة الآن...',
    photoReplayLabel: 'إعادة الإظهار',
    photoZoomLabel: 'تكبير الصورة',
    photoRevealLabel: 'طريقة ظهور صور البولارويد',
    photoRevealShake: 'تحريك الجهاز',
    photoRevealShakeDesc: 'تظهر سوداء وتوضح عند تحريك الهاتف أو التمرير عليها',
    photoRevealPrint: 'طباعة من الأعلى',
    photoRevealPrintDesc: 'تتحمّل بانسيابية من الأعلى للأسفل كأنها تُطبع الآن',
    searchSheetBtn: 'بحث في الرسائل',
    searchPlaceholder: 'ابحث داخل الورقة...',
    searchNoMatches: 'لا توجد نتائج',
    searchPrevMatch: 'النتيجة السابقة',
    searchNextMatch: 'النتيجة التالية',
    searchOlderBtn: 'بحث في الأقدم',
    closeSearchLabel: 'إغلاق البحث',
    likeMessageLabel: 'إعجاب بالختم الشمعي',
    unlikeMessageLabel: 'إزالة الختم الشمعي',
    loadOlderMessagesBtn: 'تحميل رسائل أقدم',
    loadingOlderMessagesLabel: 'جاري تحميل الأقدم...',
    typingNowStatus: 'يكتب الآن...',
    pinMessageLabel: 'تثبيت بدبوس ورقي',
    unpinMessageLabel: 'إلغاء التثبيت',
    pinFailedNotice: 'تعذر حفظ تثبيت الرسالة الآن. حاول مرة أخرى.',
    pinnedPaperLabel: 'رسالة مثبّتة',
    jumpToPinnedLabel: 'الانتقال للرسالة المثبّتة',
  },
  en: {
    appName: 'Dear',
    brandTagline: 'another way to communicate',
    inboxTitle: 'Letters',
    switchUserBtn: 'Edit Profile',
    profileSectionTitle: 'Profile Customization',
    displayNameLabel: 'Display Name',
    handleLabel: 'Username (@handle)',
    bioLabel: 'Short Bio',
    bioPlaceholder: 'A quiet line about you (optional)...',
    avatarLabel: 'Profile Photo',
    uploadAvatarBtn: 'Choose Photo',
    changeAvatarBtn: 'Change Photo',
    removeAvatarBtn: 'Remove',
    avatarError: 'Could not process that image. Please try another.',
    saveProfileBtn: 'Save Profile',
    profileSavedLabel: 'Profile saved',
    typingPlaceholder: 'Type here to stamp onto the paper...',
    sendBtn: 'Stamp & Send',
    liveTypingRemote: 'typing live...',
    onlineCount: 'online',
    exportLetter: 'Export Paper (.txt)',
    optionsTitle: 'Typewriter & Lamp Settings',
    settingsGroupAppearance: 'Appearance',
    settingsGroupPaper: 'Paper',
    settingsGroupSounds: 'Sounds',
    settingsGroupConversation: 'Conversation',
    themeLabel: 'Theme',
    themeClassic: 'Classic Atelier',
    themeFarahPink: "Farah's Pink World",
    lampLabel: 'Lamp Mode',
    lampCozy: 'Cozy Spot',
    lampDesk: 'Desk Lamp',
    lampDaylight: 'Daylight',
    paperLabel: 'Paper Stock',
    paperKraft: 'Kraft Fiber',
    paperCream: 'Aged Cotton',
    paperObsidian: 'Midnight',
    inkLabel: 'Ink Ribbon',
    inkCarbon: 'Carbon',
    inkCobalt: 'Cobalt',
    inkCrimson: 'Crimson',
    soundLabel: 'Typewriter Sound',
    soundProfileLabel: 'Keybed Character',
    soundOlympia: 'Crisp Mechanical',
    soundIvory: 'Soft Ivory',
    soundBrass: 'Brass Studio',
    testSoundBtn: 'Test Sound',
    liveStreamLabel: 'Stream my keystrokes live',
    readReceiptsLabel: 'Read Receipts',
    readReceiptsPrivacyHint:
      "When disabled, others won't see when you've read their messages, and you won't see when they've read yours.",
    readReceiptSeen: 'Read',
    languageLabel: 'Language',
    on: 'On',
    off: 'Off',
    disabledLabel: 'Disabled',
    close: 'Close',
    installApp: 'Add to Home Screen',
    installIOS: 'Install on iPhone / iPad',
    iosTitle: 'Add Dear to Home Screen',
    iosStep1: '1. Tap the Share button in the Safari toolbar.',
    iosStep2: '2. Scroll down and tap "Add to Home Screen".',
    offlineBanner: 'Offline mode — showing cached correspondence.',
    emptySheetHint: 'Fresh sheet loaded. Start typing to hear the keys and guide the lamp.',
    emptyDeskTitle: 'Your Desk Is Ready',
    emptyDeskSubtitle: 'Search for someone by their @username to start a letter.',
    openSearchBtn: 'Find a Writer',
    searchHandlePlaceholder: 'Search by @username...',
    searchBtn: 'Find',
    searchingLabel: 'Searching...',
    startCorrespondence: 'Open Letter',
    userNotFound: 'No writer found with that @username.',
    selfSearchNotice: 'That is your own username.',
    invalidHandleError: 'Username must be 2–24 characters using letters, numbers, or (._-).',
    handleTakenError: 'That username is already taken. Please choose another.',
    noConversationsYet: 'No correspondence yet. Search by @username above to start writing.',
    cancel: 'Cancel',
    backToSheets: 'Letters',
    openSheets: 'Correspondence List',
    googleSignIn: 'Sign in with Google',
    googleSignOut: 'Sign Out',
    signInFailed: 'Unable to complete sign-in. Allow popups and try again.',
    signInUnauthorizedDomain: 'This domain is not yet authorized for sign-in:',
    signInPopupBlocked: 'The Google sign-in popup was blocked. Allow popups and try again.',
    signInCancelled: 'Google sign-in was cancelled before completion.',
    chooseUsernameTitle: 'Choose Your Username',
    chooseUsernameSubtitle: 'Friends will search for this @username to start writing with you.',
    handleFormatHint: 'Lowercase letters, numbers, or ( . _ - ) without spaces.',
    continueBtn: 'Save & Enter Desk',
    savingBtn: 'Saving...',
    feedbackTitle: 'Feedback',
    feedbackPlaceholder: 'Share thoughts, ideas, or report any issue...',
    feedbackSendBtn: 'Send Feedback',
    feedbackSendingBtn: 'Sending...',
    feedbackSuccess: 'Thank you! Your feedback has been saved.',
    feedbackError: 'Unable to send feedback. Please try again.',
    feedbackNewBtn: 'Send another note',
    adminFeedbackTitle: 'Feedback Inbox (Admin Only)',
    adminFeedbackEmpty: 'No feedback received yet.',
    adminFeedbackDelete: 'Delete',
    unverifiedEmailNotice: 'A Google account with a verified email is required to sign in.',
    notesTitle: 'Notes',
    notesSubtitle: 'Your private paper sheet',
    notesBadge: 'Private',
    emptyNotesHint: 'Your notes sheet is ready. Type your thoughts and stamp them here.',
    welcomeWriteNoteTitle: 'Write a Note',
    welcomeWriteNoteDesc: 'Open your private sheet and jot down thoughts quietly on paper.',
    welcomeFindPersonTitle: 'Find Someone',
    welcomeFindPersonDesc: 'Search by @username — and remember to begin your letter with "Dear".',
    welcomeRecentTitle: 'Recent Letters',
    homeBtn: 'Home',
    homeDeskLabel: 'Back to Home',
    unreadMessagesLabel: 'New messages',
    deleteMessageLabel: 'Delete message',
    deleteBothNoticeTitle: 'Delete for Both Sides',
    deleteBothNoticeBody:
      'One-time notice: Deleting a message permanently removes it from both your sheet and the other person’s sheet.',
    deleteBothConfirmBtn: 'Delete for Both',
    deleteConversationBtn: 'Delete Conversation',
    deleteConversationTitle: 'Delete Conversation',
    deleteConversationBody:
      'This will permanently delete this conversation and all of its messages for both participants.',
    deleteConversationConfirmBtn: 'Delete Conversation',
    inviteLinkLabel: 'Your Direct Invite Link',
    copyInviteLinkBtn: 'Copy Invite Link',
    inviteLinkCopied: 'Link Copied ✓',
    inviteBannerPrefix: 'Direct invitation to write with',
    inviteBannerAction: 'Sign in to open your correspondence sheet automatically.',
    inviteSelfNotice: 'That is your own personal invite link — share it with someone to write.',
    inviteNotFoundNotice: 'Could not find the writer for that invite link.',
    deleteAccountBtn: 'Delete Account',
    deleteAccountHint: 'Permanently remove your account, @username, notes, and letters',
    deleteAccountTitle: 'Delete Account Permanently',
    deleteAccountBody:
      'This will permanently delete your account, @username, personal notes, and all correspondence threads and messages. This action cannot be undone.',
    deleteAccountConfirmWordLabel: 'To confirm, type DELETE below:',
    deleteAccountConfirmBtn: 'Yes, Delete My Account',
    deletingAccountBtn: 'Deleting Account...',
    deleteAccountReauthCancelled: 'Google verification was cancelled. Your account was not deleted.',
    deleteAccountPopupBlocked: 'Unable to open the Google verification popup. Allow popups and try again.',
    deleteAccountFailed: 'Unable to delete your account right now. Sign out, sign back in, and try again.',
    deleteAccountSuccessNotice: 'Your account and all data have been permanently deleted.',
    betaNoticeTitle: 'Early Beta Preview',
    betaNoticeBody:
      'This is an early preview version of Dear. The interface and some features may change in the final release. Please share any ideas or report any issues through the Feedback section in Settings.',
    betaNoticeAckBtn: 'Got it, continue',
    betaNoticeFeedbackBtn: 'Open Feedback',
    updateNoticeBadge: 'What’s New',
    updateNoticeTitle: 'Update 0.5',
    updateNoticeSubtitle: 'Highlights & improvements in this release:',
    updateNoticeItems: [
      'Added a live typing indicator so you can now see when your partner is typing in real time.',
      'You can now pin messages with a paperclip inside both personal notes and conversations.',
      'Added a heart wax-seal like button directly on messages.',
      'You can now easily search within any opened note or conversation.',
      'Added overall performance improvements and reliability fixes.',
    ],
    updateNoticeAckBtn: 'Got it, continue',
    updateNoticeSettingsBtn: 'Open Settings',
    notificationsLabel: 'Message Notifications',
    notificationsEnableBtn: 'Enable Alerts',
    notificationsBlockedLabel: 'Blocked',
    notificationsHintDefault:
      'Allow alerts to receive new message notifications with the sender’s name and message preview even when the app is closed.',
    notificationsHintGranted:
      'Alerts enabled: you will receive notifications with the sender’s name and message preview even when the app is closed.',
    notificationsHintDenied:
      'Notifications are blocked in browser settings. Allow site notifications to turn them on.',
    notificationsHintUnsupported:
      'On iPhone: add Dear to your Home Screen first, then open it from there to enable system alerts.',
    notificationsNewLetterFrom: 'New letter from',
    notificationsNewLetterBodyFallback: 'لديك رسالة جديدة',
    caretMoveLeft: 'Move cursor left',
    caretMoveRight: 'Move cursor right',
    caretWordLeft: 'Previous/next word left',
    caretWordRight: 'Previous/next word right',
    draftLabel: 'Draft',
    replyMessageLabel: 'Reply with quote',
    replyingToLabel: 'Replying to',
    cancelReplyLabel: 'Cancel reply',
    jumpToQuotedLabel: 'Jump to quoted message',
    photoAttachBtn: 'Attach Polaroid photo',
    photoRemoveBtn: 'Remove photo',
    photoCaptionPlaceholder: 'Add a caption under the photo (optional)...',
    photoProcessingLabel: 'Preparing & encrypting...',
    photoSendingLabel: 'Sending photo...',
    photoError: 'Could not process or send that photo. Please try another.',
    photoPreviewLabel: '📷 Polaroid photo',
    photoDecryptingLabel: 'Decrypting photo...',
    photoLoadErrorLabel: 'Unable to open photo',
    photoRetryLabel: 'Retry',
    photoShakeHint: 'Shake your device or rub the frame to develop',
    photoShakeTapHint: 'Tap or rub the frame to develop',
    photoPrintingLabel: 'Printing Polaroid...',
    photoReplayLabel: 'Replay reveal',
    photoZoomLabel: 'View full photo',
    photoRevealLabel: 'Polaroid Reveal Style',
    photoRevealShake: 'Shake to Develop',
    photoRevealShakeDesc: 'Starts dark and develops as you shake or rub',
    photoRevealPrint: 'Top-to-Bottom Print',
    photoRevealPrintDesc: 'Smoothly prints from top to bottom',
    searchSheetBtn: 'Search messages',
    searchPlaceholder: 'Search this sheet...',
    searchNoMatches: 'No matches',
    searchPrevMatch: 'Previous match',
    searchNextMatch: 'Next match',
    searchOlderBtn: 'Load older to search',
    closeSearchLabel: 'Close search',
    likeMessageLabel: 'Like with heart wax seal',
    unlikeMessageLabel: 'Remove heart wax seal',
    loadOlderMessagesBtn: 'Load older messages',
    loadingOlderMessagesLabel: 'Loading older...',
    typingNowStatus: 'typing now...',
    pinMessageLabel: 'Pin with paperclip',
    unpinMessageLabel: 'Unpin message',
    pinFailedNotice: 'Unable to save pinned message right now. Please try again.',
    pinnedPaperLabel: 'Pinned note',
    jumpToPinnedLabel: 'Jump to pinned message',
  },
};
