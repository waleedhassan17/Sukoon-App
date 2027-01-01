/**
 * HomeScreen - Sukoon Spiritual Dashboard
 * Premium, refined spiritual experience with elegant aesthetics
 */
import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Animated,
  Dimensions,
  TextInput,
  Platform,
  Keyboard,
  ActivityIndicator,
  AppState,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Ionicons from '@expo/vector-icons/Ionicons';
import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import FontAwesome6 from '@expo/vector-icons/FontAwesome6';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { useTheme } from '@/contexts/ThemeContext';
import Hero, { HeroIconButton } from '@/components/Hero';
import DirChevron from '@/components/DirChevron';
import { useFontSize } from '@/contexts/FontSizeContext';
import { VoiceInputButton } from '@/components/VoiceInputButton';
import QuranVoiceModal from '@/components/QuranVoiceModal';
import { ReadingProgress } from '@/lib/readingProgress';
import { dayNumber, todaysAyah } from '@/lib/dailyAyah';
import { PrayerTimesService } from '@/lib/prayerTimes';
import { usePrayerTimes } from '@/lib/usePrayerTimes';
import { formatHijri } from '@/lib/hijri';
import { useHijriOffset } from '@/lib/hijriOffset';
import { prayerNameKey } from '@/lib/prayerFormat';
import { shouldAutoSubmitVoice, speechLangForLocale, VOICE_SUBMIT_DELAY_MS } from '@/lib/voiceSubmit';
import { t, useLocale } from '@/lib/i18n';
import { withAlpha } from '@/lib/color';
import { BRAND, SHADOWS, RADIUS, SPACING, TYPOGRAPHY, MIN_TOUCH } from '@/constants/theme';
import { useShare } from '@/contexts/ShareContext';
import { EmotionService } from '@/lib/emotionService';
import QuranText from '@/components/quran/QuranText';

const { width } = Dimensions.get('window');
const CARD_GAP = 12;
const CTA_IDLE_DARK = ['rgba(255,255,255,0.06)', 'rgba(255,255,255,0.06)'] as const;

/** The closing card's verse, as the Mushaf writes it (tools/quote-quran.ts writes the text). */
const CLOSING_VERSE = { surah: 13, ayah: 28, arabic: 'اَلَا بِذِكْرِ اللّٰهِ تَطْمَٮِٕنُّ الْقُلُوْبُ ؕ' };

function getGreeting(): string {
  const h = new Date().getHours();
  if (h < 5) return 'Assalamu Alaikum';
  if (h < 12) return 'Good Morning';
  if (h < 17) return 'Good Afternoon';
  if (h < 21) return 'Good Evening';
  return 'Assalamu Alaikum';
}

/* ─── Staggered fade-in hook ─── */
function useStaggeredEntry(count: number, baseDelay = 80) {
  const anims = useRef(Array.from({ length: count }, () => new Animated.Value(0))).current;
  const slides = useRef(Array.from({ length: count }, () => new Animated.Value(24))).current;

  useEffect(() => {
    const animations = anims.map((anim, i) =>
      Animated.parallel([
        Animated.timing(anim, {
          toValue: 1,
          duration: 500,
          delay: i * baseDelay + 200,
          useNativeDriver: true,
        }),
        Animated.timing(slides[i], {
          toValue: 0,
          duration: 500,
          delay: i * baseDelay + 200,
          useNativeDriver: true,
        }),
      ])
    );
    Animated.stagger(0, animations).start();
  }, []);

  return anims.map((opacity, i) => ({ opacity, transform: [{ translateY: slides[i] }] }));
}

/* ─── Divider ─── */
const SectionDivider = ({ borderColor }: { borderColor: string }) => (
  <View style={styles.divider}>
    <View style={[styles.dividerDot, { backgroundColor: borderColor }]} />
    <View style={[styles.dividerLine, { backgroundColor: borderColor }]} />
    <View style={[styles.dividerDot, { backgroundColor: borderColor }]} />
  </View>
);

/** The Daily Ayah card's verse for `now`'s local day (same shape the card and share sheet read). */
function homeAyah(now: Date) {
  const a = todaysAyah(now);
  if (!a) return null;
  return {
    day: dayNumber(now),
    surah: a.surah,
    ayah: a.ayah,
    surahName: a.surahName,
    arabic: a.arabic,
    english: a.en,
    urdu: a.ur,
  };
}

/* ═══════════════════════════════════════════════
   MAIN HOME SCREEN COMPONENT
   ═══════════════════════════════════════════════ */

export default function HomeScreen() {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  // Dark mode gets its own treatment of the hero search, the icon wells and the feature cards;
  // light mode is the owner's reference look and must not move (see docs/design-system.md).
  const isDark = theme.mode === 'dark';
  const wellAlpha = (light: string, dark: string) => (isDark ? dark : light);
  const { sizes } = useFontSize();
  const { shareAyah } = useShare();
  const router = useRouter();
  const locale = useLocale();
  const hijriOffset = useHijriOffset();

  const heroFade = useRef(new Animated.Value(0)).current;
  const heroSlide = useRef(new Animated.Value(30)).current;

  const [emotionText, setEmotionText] = useState('');
  const [voiceVisible, setVoiceVisible] = useState(false);
  // Today's verse from the bundled list: offline, and the same one the
  // home-screen widget shows. Re-picked when the app comes back on a new day.
  const [dailyAyah, setDailyAyah] = useState(() => homeAyah(new Date()));
  const [streak, setStreak] = useState(0);
  const [lastSeen, setLastSeen] = useState<any>(null);
  // Prayer times: computed offline from the last-known location, refreshed from
  // GPS in the background (and re-lays the notification window if the user moved).
  const prayer = usePrayerTimes({ askPermission: 'ifNoLocation' });
  const nextPrayer = prayer.next;
  const [inputFocused, setInputFocused] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [voiceDetecting, setVoiceDetecting] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState('idle');
  const [interimText, setInterimText] = useState('');

  // Recording pulse animation
  const recordPulse = useRef(new Animated.Value(1)).current;
  const recordOpacity = useRef(new Animated.Value(0.4)).current;

  // Waveform bars animation (3 bars with staggered timing)
  const waveBar1 = useRef(new Animated.Value(0.3)).current;
  const waveBar2 = useRef(new Animated.Value(0.5)).current;
  const waveBar3 = useRef(new Animated.Value(0.3)).current;

  // 7 staggered sections
  const sectionAnims = useStaggeredEntry(7, 90);

  // Recording animation lifecycle — pulse dot + waveform bars
  useEffect(() => {
    if (isRecording && voiceStatus !== 'processing') {
      // Breathing pulse on the dot
      const pulseLoop = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(recordPulse, { toValue: 1.4, duration: 600, useNativeDriver: true }),
            Animated.timing(recordOpacity, { toValue: 1, duration: 600, useNativeDriver: true }),
          ]),
          Animated.parallel([
            Animated.timing(recordPulse, { toValue: 1, duration: 600, useNativeDriver: true }),
            Animated.timing(recordOpacity, { toValue: 0.4, duration: 600, useNativeDriver: true }),
          ]),
        ])
      );
      // Waveform bars — staggered bounce
      const waveLoop = Animated.loop(
        Animated.stagger(120, [
          Animated.sequence([
            Animated.timing(waveBar1, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(waveBar1, { toValue: 0.3, duration: 300, useNativeDriver: true }),
          ]),
          Animated.sequence([
            Animated.timing(waveBar2, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(waveBar2, { toValue: 0.3, duration: 300, useNativeDriver: true }),
          ]),
          Animated.sequence([
            Animated.timing(waveBar3, { toValue: 1, duration: 300, useNativeDriver: true }),
            Animated.timing(waveBar3, { toValue: 0.3, duration: 300, useNativeDriver: true }),
          ]),
        ])
      );
      pulseLoop.start();
      waveLoop.start();
      return () => { pulseLoop.stop(); waveLoop.stop(); };
    } else if (isRecording && voiceStatus === 'processing') {
      // Steady state while native recognizer finalizes
      Animated.parallel([
        Animated.timing(recordPulse, { toValue: 1, duration: 200, useNativeDriver: true }),
        Animated.timing(recordOpacity, { toValue: 0.7, duration: 200, useNativeDriver: true }),
        Animated.timing(waveBar1, { toValue: 0.5, duration: 200, useNativeDriver: true }),
        Animated.timing(waveBar2, { toValue: 0.5, duration: 200, useNativeDriver: true }),
        Animated.timing(waveBar3, { toValue: 0.5, duration: 200, useNativeDriver: true }),
      ]).start();
    } else {
      recordPulse.setValue(1);
      recordOpacity.setValue(0.4);
      waveBar1.setValue(0.3);
      waveBar2.setValue(0.3);
      waveBar3.setValue(0.3);
    }
  }, [isRecording, voiceStatus]);

  const quickEmotions = useMemo(() => [
    { name: 'Peaceful', icon: 'leaf-outline' as const, color: theme.emotionPeaceful },
    { name: 'Grateful', icon: 'heart-outline' as const, color: theme.emotionGrateful },
    { name: 'Anxious', icon: 'thunderstorm-outline' as const, color: theme.emotionAnxious },
    { name: 'Sad', icon: 'rainy-outline' as const, color: theme.emotionSad },
    { name: 'Hopeful', icon: 'sunny-outline' as const, color: theme.emotionHopeful },
    { name: 'Lost', icon: 'compass-outline' as const, color: theme.emotionLost },
  ], [theme]);

  const quickActions = useMemo(() => [
    { label: 'Tasbeeh', icon: 'ellipse-outline' as const, family: 'ion' as const, route: '/tools/tasbeeh', gradient: theme.actionGradient1 },
    { label: 'Qiblah', icon: 'kaaba' as const, family: 'fa6' as const, route: '/tools/qiblah', gradient: theme.actionGradient2 },
    { label: 'Prayer', icon: 'mosque' as const, family: 'mci' as const, route: '/tools/prayer', gradient: theme.actionGradient3 },
    { label: t('listen.title'), icon: 'headset-outline' as const, family: 'ion' as const, route: '/listen', gradient: theme.actionGradient4 },
    { label: 'Insights', icon: 'bar-chart-outline' as const, family: 'ion' as const, route: '/insights', gradient: theme.actionGradient4 },
  ], [theme, locale]);

  useEffect(() => {
    Animated.parallel([
      Animated.timing(heroFade, { toValue: 1, duration: 800, useNativeDriver: true }),
      Animated.spring(heroSlide, { toValue: 0, tension: 40, friction: 10, useNativeDriver: true }),
    ]).start();
    loadData();
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      const now = new Date();
      setDailyAyah(prev => (prev && prev.day === dayNumber(now) ? prev : homeAyah(now)));
    });
    return () => sub.remove();
  }, []);

  const loadData = async () => {
    ReadingProgress.getStreak().then(setStreak).catch(() => {});
    ReadingProgress.getLastSeen().then(setLastSeen).catch(() => {});
    EmotionService.warmUp().catch(() => {}); // Pre-warm ML API
  };

  // Debounce ref to prevent double navigation from rapid taps
  const isNavigatingRef = useRef(false);
  const voiceSubmitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastWarmRef = useRef(0);

  /** Wake the (sleeping) emotion API a little before it is needed. Cheap + bounded. */
  const warmEmotionApi = useCallback(() => {
    const now = Date.now();
    if (now - lastWarmRef.current < 20_000) return;
    lastWarmRef.current = now;
    EmotionService.warmUp().catch(() => {});
  }, []);

  /**
   * Detect emotions for `raw` and open the result screen.
   *
   * Takes the text as an ARGUMENT on purpose: the voice path calls this the
   * instant speech finishes, when React state (`emotionText`, `isRecording`) has
   * not caught up yet — reading it here would submit stale/empty text.
   */
  const submitEmotion = useCallback((raw: string) => {
    const text = raw.trim();
    if (!text || isNavigatingRef.current) return;
    isNavigatingRef.current = true;

    Keyboard.dismiss();
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    setIsSubmitting(true);

    router.push({ pathname: '/emotion-result', params: { text } });
    setTimeout(() => {
      isNavigatingRef.current = false;
      setIsSubmitting(false);
    }, 1000);
  }, [router]);

  const handleAnalyze = useCallback(() => {
    if (isRecording || isSubmitting || voiceDetecting) return;
    submitEmotion(emotionText);
  }, [emotionText, isRecording, isSubmitting, voiceDetecting, submitEmotion]);

  const cancelVoiceSubmit = useCallback(() => {
    if (voiceSubmitTimer.current) {
      clearTimeout(voiceSubmitTimer.current);
      voiceSubmitTimer.current = null;
    }
    setVoiceDetecting(false);
  }, []);

  /**
   * The user finished speaking (silence, end of speech, or tapped stop) and we
   * have real text → detect their emotions automatically after a short beat.
   * Editing or clearing the text during that beat cancels it.
   */
  const handleVoiceFinal = useCallback((fullText: string) => {
    if (!shouldAutoSubmitVoice(fullText)) return;
    if (voiceSubmitTimer.current) clearTimeout(voiceSubmitTimer.current);
    setVoiceDetecting(true);
    voiceSubmitTimer.current = setTimeout(() => {
      voiceSubmitTimer.current = null;
      setVoiceDetecting(false);
      submitEmotion(fullText);
    }, VOICE_SUBMIT_DELAY_MS);
  }, [submitEmotion]);

  useEffect(() => () => {
    if (voiceSubmitTimer.current) clearTimeout(voiceSubmitTimer.current);
  }, []);

  const handleEmotionQuick = useCallback((name: string) => {
    if (isNavigatingRef.current) return;
    isNavigatingRef.current = true;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.push({ pathname: '/emotion-result', params: { text: `I'm feeling ${name.toLowerCase()}`, staticEmotion: name } });
    setTimeout(() => { isNavigatingRef.current = false; }, 1000);
  }, []);

  const canAnalyze = emotionText.trim().length > 0 && !isRecording && !isSubmitting && !voiceDetecting;
  // The Find Guidance button: idle = a quiet ghost in dark (a dimmed green slab looked muddy), mint once there is text.
  const ctaActive = canAnalyze || isSubmitting || voiceDetecting;
  const ctaInk = isDark ? (ctaActive ? theme.textOnPrimary : withAlpha(theme.textOnDark, 0.55)) : '#fff';
  const ctaColors = isDark
    ? ctaActive
      ? ([theme.primaryLight, theme.primary] as const)
      : CTA_IDLE_DARK
    : theme.actionGradient1;
  // Dark feature cards (Daily Ayah, closing verse) reuse the header's colours, lit from the top-left.
  const reversedHeader = [theme.headerGradient[2], theme.headerGradient[1], theme.headerGradient[0]] as const;

  // Memoized callbacks — no inline functions in JSX
  const handleTextChange = useCallback((text: string) => {
    cancelVoiceSubmit(); // the user is editing what was heard — don't auto-submit over them
    setEmotionText(text);
    setVoiceError(null);
  }, [cancelVoiceSubmit]);

  const handleVoiceTextAppended = useCallback((newText: string) => {
    setEmotionText(newText);
    setVoiceError(null);
  }, []);

  const handleVoiceClear = useCallback(() => {
    cancelVoiceSubmit();
    setEmotionText('');
    setVoiceError(null);
  }, [cancelVoiceSubmit]);

  const handleVoiceError = useCallback((error: string) => {
    setVoiceError(error);
  }, []);

  const handleRecordingChange = useCallback((recording: boolean) => {
    setIsRecording(recording);
    if (recording) {
      cancelVoiceSubmit(); // a new recording supersedes any pending auto-submit
      warmEmotionApi(); // wake the API while the user is still talking
    } else {
      setVoiceStatus('idle');
      setInterimText('');
    }
  }, [cancelVoiceSubmit, warmEmotionApi]);

  const handleVoiceStatusChange = useCallback((s: any) => {
    setVoiceStatus(s);
  }, []);

  const handleInterimText = useCallback((text: string) => {
    setInterimText(text);
  }, []);

  // Stable identity matters: QuranVoiceModal restarts its mic session whenever
  // this prop changes, and an inline arrow changes on every Home-screen render.
  const handleVoiceModalClose = useCallback(() => setVoiceVisible(false), []);

  const handleInputFocus = useCallback(() => {
    setInputFocused(true);
    warmEmotionApi();
  }, [warmEmotionApi]);
  const handleInputBlur = useCallback(() => setInputFocused(false), []);

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingBottom: insets.bottom + 100 }}
      >
        {/* ═══════════════ HERO HEADER ═══════════════ */}
        <Animated.View style={{ opacity: heroFade, transform: [{ translateY: heroSlide }] }}>
          <Hero style={[styles.heroGradient, { paddingTop: insets.top + 16 }]}>


            {/* Top bar */}
            <View style={styles.heroTopBar}>
              <View>
                <Text style={[styles.heroDate, { color: theme.textOnDarkMuted }]}>
                  {formatHijri(new Date(), 'en', hijriOffset)}
                </Text>
              </View>
              <View style={styles.heroTopRight}>
                <HeroIconButton icon="notifications-outline" onPress={() => router.push('/notifications' as any)} />
              </View>
            </View>

            {/* Greeting */}
            <View style={styles.heroGreeting}>
              <Text style={styles.heroGreetingText}>{getGreeting()}</Text>
              <Text style={[styles.heroSubtitle, { color: theme.textOnDarkMuted }]}>Find peace through Quranic guidance</Text>
            </View>

            {/* ── Guidance Input ── */}
            <View style={[
              styles.guidanceCard,
              isDark ? styles.guidanceCardDark : { backgroundColor: theme.surfaceElevated },
              inputFocused && { shadowColor: theme.accentWarm },
              !isDark && isRecording && { borderWidth: 1.5, borderColor: theme.accent + '30' },
            ]}>
              <View style={[
                styles.guidanceInputRow,
                isDark ? styles.guidanceInputRowDark : { backgroundColor: theme.surfaceMuted },
                isDark && inputFocused && { borderColor: withAlpha(theme.primary, 0.75) },
                isRecording && { backgroundColor: theme.accent + '06' },
                isDark && isRecording && { borderColor: withAlpha(theme.accent, 0.5) },
              ]}>
                {isRecording ? (
                  <View style={styles.recordingLeft}>
                    <Animated.View
                      style={[
                        styles.recordingDot,
                        {
                          backgroundColor: theme.accent,
                          transform: [{ scale: recordPulse }],
                          opacity: recordOpacity,
                        },
                      ]}
                    />
                    <View style={styles.waveformBars}>
                      {[waveBar1, waveBar2, waveBar3].map((bar, i) => (
                        <Animated.View
                          key={i}
                          style={[
                            styles.waveBar,
                            {
                              backgroundColor: theme.accent,
                              transform: [{ scaleY: bar }],
                            },
                          ]}
                        />
                      ))}
                    </View>
                  </View>
                ) : (
                  <Ionicons name="search-outline" size={18} color={theme.textTertiary} />
                )}
                {isRecording ? (
                  <View style={styles.recordingContainer}>
                    {interimText ? (
                      <Text
                        style={[styles.interimText, { color: theme.text }]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {interimText}
                      </Text>
                    ) : (
                      <Text style={[styles.recordingText, { color: theme.accent }]}>
                        {voiceStatus === 'processing' ? 'Processing...' : 'Listening...'}
                      </Text>
                    )}
                  </View>
                ) : (
                  <TextInput
                    style={[styles.guidanceInput, { color: theme.text }]}
                    placeholder="What's on your heart today?"
                    placeholderTextColor={theme.textTertiary}
                    value={emotionText}
                    onChangeText={handleTextChange}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                    onSubmitEditing={handleAnalyze}
                    returnKeyType="search"
                    multiline={false}
                  />
                )}
                <VoiceInputButton
                  searchText={emotionText}
                  onTextAppended={handleVoiceTextAppended}
                  onFinalTranscript={handleVoiceFinal}
                  lang={speechLangForLocale(locale)}
                  micLabel={t('voice.micLabel')}
                  onClear={handleVoiceClear}
                  onInterimText={handleInterimText}
                  onRecordingChange={handleRecordingChange}
                  onStatusChange={handleVoiceStatusChange}
                  onError={handleVoiceError}
                  iconSize={18}
                  iconColor={theme.textTertiary}
                  activeColor={theme.accent}
                />
              </View>
              {voiceError && (
                <Text style={[styles.errorText, { color: theme.emotionAnxious }]}>
                  {voiceError}
                </Text>
              )}
              <TouchableOpacity
                onPress={handleAnalyze}
                disabled={!canAnalyze}
                activeOpacity={0.8}
                style={{ opacity: isDark || ctaActive ? 1 : 0.4 }}
              >
                <LinearGradient
                  colors={ctaColors}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.guidanceBtn}
                >
                  {isSubmitting || voiceDetecting ? (
                    <ActivityIndicator size={16} color={ctaInk} />
                  ) : (
                    <Ionicons name="sparkles" size={16} color={ctaInk} />
                  )}
                  <Text style={[styles.guidanceBtnText, { color: ctaInk }]}>
                    {voiceDetecting ? t('voice.detecting') : isSubmitting ? 'Finding...' : 'Find Guidance'}
                  </Text>
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </Hero>
        </Animated.View>

        <View style={styles.body}>

          {/* ═══════════════ STATS STRIP ═══════════════ */}
          <Animated.View style={[styles.statsStrip, { backgroundColor: theme.surfaceElevated, shadowColor: theme.shadowColor }, isDark && { borderWidth: 1, borderColor: theme.border }, sectionAnims[0]]}>
            {/* Next Prayer — tap for the full schedule */}
            <TouchableOpacity
              style={styles.statItem}
              activeOpacity={0.7}
              onPress={() => router.push('/tools/prayer')}
              accessibilityRole="button"
              accessibilityLabel={
                nextPrayer
                  ? `${t('prayer.nextPrayer')}: ${t(prayerNameKey(nextPrayer.key, nextPrayer.time))}, ${PrayerTimesService.formatInstant(nextPrayer.time.getTime(), prayer.tz)}`
                  : t('prayer.title')
              }
            >
              <View style={[styles.statIconWrap, { backgroundColor: theme.primaryMuted + wellAlpha('20', '33') }]}>
                <Ionicons name="moon-outline" size={16} color={theme.primary} />
              </View>
              <View style={styles.statTextWrap}>
                <Text style={[styles.statLabel, { color: theme.textSecondary }]} numberOfLines={1}>
                  {nextPrayer ? t('prayer.nextPrayer').toUpperCase() : t('prayer.title')}
                </Text>
                <Text style={[styles.statValue, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
                  {nextPrayer ? t(prayerNameKey(nextPrayer.key, nextPrayer.time)) : '—'}
                </Text>
                {nextPrayer && (
                  <Text style={[styles.statSub, { color: theme.textSecondary }]} numberOfLines={1}>
                    {PrayerTimesService.formatInstant(nextPrayer.time.getTime(), prayer.tz)}
                    {nextPrayer.isTomorrow ? ` · ${t('prayer.tomorrow')}` : ''}
                  </Text>
                )}
              </View>
            </TouchableOpacity>

            <View style={[styles.statDivider, { backgroundColor: theme.border }]} />

            {/* Streak */}
            <View style={styles.statItem}>
              <View style={[styles.statIconWrap, { backgroundColor: theme.accentWarm + '30' }]}>
                <Ionicons name="flame-outline" size={16} color={theme.accentWarm} />
              </View>
              <View style={styles.statTextWrap}>
                <Text style={[styles.statLabel, { color: theme.textTertiary }]}>Streak</Text>
                <Text style={[styles.statValue, { color: theme.text }]}>
                  {streak} <Text style={[styles.statUnit, { color: theme.textTertiary }]}>days</Text>
                </Text>
              </View>
            </View>

            <View style={[styles.statDivider, { backgroundColor: theme.border }]} />

            {/* Quran */}
            <TouchableOpacity
              style={styles.statItem}
              onPress={() => router.push('/(tabs)/quran')}
              activeOpacity={0.7}
            >
              <View style={[styles.statIconWrap, { backgroundColor: theme.emotionLost + wellAlpha('20', '33') }]}>
                <Ionicons name="book-outline" size={16} color={theme.emotionLost} />
              </View>
              <View style={styles.statTextWrap}>
                <Text style={[styles.statLabel, { color: theme.textTertiary }]}>Quran</Text>
                <Text style={[styles.statValue, { color: theme.text }]}>114</Text>
                <Text style={[styles.statSub, { color: theme.textTertiary }]}>Surahs</Text>
              </View>
            </TouchableOpacity>
          </Animated.View>

          {/* ═══════════════ RESUME READING ═══════════════ */}
          {lastSeen && (
            <Animated.View style={sectionAnims[1]}>
              <TouchableOpacity
                onPress={() => router.push(`/quran/${lastSeen.surah}?startAyah=${lastSeen.ayah}`)}
                activeOpacity={0.85}
                style={[styles.resumeCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
              >
                <View style={styles.resumeLeft}>
                  <View style={[styles.resumeIconWrap, { backgroundColor: theme.primaryMuted + wellAlpha('20', '33') }]}>
                    <Ionicons name="bookmark" size={18} color={theme.primary} />
                  </View>
                  <View style={styles.resumeTextWrap}>
                    <Text style={[styles.resumeTitle, { color: theme.text }]}>Continue Reading</Text>
                    <Text style={[styles.resumeSub, { color: theme.textSecondary }]}>{lastSeen.surahName ? `${lastSeen.surahName}` : `Surah ${lastSeen.surah}`} · Ayah {lastSeen.ayah}</Text>
                  </View>
                </View>
                <DirChevron dir="forward" size={18} color={theme.textTertiary} />
              </TouchableOpacity>
            </Animated.View>
          )}

          {/* ═══════════════ QUICK EMOTIONS ═══════════════ */}
          <Animated.View style={[styles.section, sectionAnims[2]]}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>How are you feeling?</Text>
              <Text style={[styles.sectionSub, { color: theme.textSecondary }]}>Tap for Quranic guidance</Text>
            </View>
            <View style={styles.emotionsGrid}>
              {quickEmotions.map((em, i) => (
                <TouchableOpacity
                  key={em.name}
                  onPress={() => handleEmotionQuick(em.name)}
                  activeOpacity={0.75}
                  style={[styles.emotionCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                >
                  <View style={[styles.emotionIconWrap, { backgroundColor: em.color + wellAlpha('14', '26') }]}>
                    <Ionicons name={em.icon} size={22} color={em.color} />
                  </View>
                  <Text style={[styles.emotionLabel, { color: theme.text }]}>{em.name}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Animated.View>

          <SectionDivider borderColor={theme.border} />

          {/* ═══════════════ DAILY AYAH ═══════════════ */}
          {dailyAyah && (
            <Animated.View style={[styles.section, sectionAnims[3]]}>
              <View style={styles.sectionHeader}>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Daily Ayah</Text>
                <Text style={[styles.sectionSub, { color: theme.textSecondary }]}>
                  {dailyAyah.surahName} ({dailyAyah.surah}:{dailyAyah.ayah})
                </Text>
              </View>
              <View style={[styles.ayahCard, isDark && { borderWidth: 1, borderColor: theme.border }]}>
                <LinearGradient
                  colors={isDark ? reversedHeader : [theme.headerGradient[0], theme.headerGradient[1]]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.ayahGradient}
                >
                  {/* Decorative corner */}
                  <View style={styles.ayahCornerDecor}>
                    <Ionicons name="sparkles" size={14} color={theme.onHeroWarm + '80'} />
                  </View>

                  <Text style={[styles.ayahEnglish, { fontSize: sizes.english, lineHeight: sizes.englishLine }]}>{dailyAyah.english}</Text>

                  {dailyAyah.urdu && (
                    <Text style={[styles.ayahUrdu, { fontSize: sizes.urdu, lineHeight: sizes.urduLine }]}>{dailyAyah.urdu}</Text>
                  )}

                  <View style={styles.ayahFooter}>
                    <View style={styles.ayahRefPill}>
                      <Ionicons name="book-outline" size={12} color={theme.onHeroWarm} />
                      <Text style={[styles.ayahRefText, { color: theme.onHeroWarm + 'D9' }]}>
                        {dailyAyah.surahName} · {dailyAyah.surah}:{dailyAyah.ayah}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.ayahShareBtn}
                      activeOpacity={0.7}
                      onPress={() => shareAyah({
                        surahName: dailyAyah.surahName,
                        surahNumber: dailyAyah.surah,
                        ayahNumber: dailyAyah.ayah,
                        arabic: dailyAyah.arabic,
                        english: dailyAyah.english,
                        urdu: dailyAyah.urdu,
                      })}
                      accessibilityRole="button"
                      accessibilityLabel={t('share.a11y.shareAyah')}
                    >
                      <View style={styles.ayahShareIcon}>
                        <Ionicons name="share-social-outline" size={16} color="rgba(255,255,255,0.85)" />
                      </View>
                    </TouchableOpacity>
                  </View>
                </LinearGradient>
              </View>
            </Animated.View>
          )}

          <SectionDivider borderColor={theme.border} />

          {/* ═══════════════ QUICK ACTIONS ═══════════════ */}
          <Animated.View style={[styles.section, sectionAnims[4]]}>
            <View style={styles.sectionHeader}>
              <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick Access</Text>
            </View>
            <View style={styles.actionsRow}>
              {quickActions.map((action) => (
                <TouchableOpacity
                  key={action.label}
                  onPress={() => router.push(action.route as any)}
                  activeOpacity={0.8}
                  style={[styles.actionCard, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                >
                  <LinearGradient
                    colors={action.gradient as [string, string]}
                    style={styles.actionIconWrap}
                  >
                    {action.family === 'fa6' ? (
                      <FontAwesome6 name={action.icon as any} size={18} color={theme.textOnDark} />
                    ) : action.family === 'mci' ? (
                      <MaterialCommunityIcons name={action.icon as any} size={20} color={theme.textOnDark} />
                    ) : (
                      <Ionicons name={action.icon as any} size={20} color={theme.textOnDark} />
                    )}
                  </LinearGradient>
                  <Text style={[styles.actionLabel, { color: theme.text }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85}>{action.label}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </Animated.View>

          <SectionDivider borderColor={theme.border} />

          {/* ═══════════════ GUIDANCE TIPS ═══════════════ */}
          <Animated.View style={[styles.section, sectionAnims[5]]}>
            <View style={[styles.tipsCard, { backgroundColor: theme.surfaceWarm, borderColor: theme.accentWarm + '26' }]}>
              <View style={styles.tipsIconRow}>
                <View style={[styles.tipsIconWrap, { backgroundColor: theme.accentWarm + wellAlpha('1F', '2E') }]}>
                  <Ionicons name="bulb-outline" size={18} color={theme.accentWarm} />
                </View>
                <Text style={[styles.tipsTitle, { color: theme.text }]}>Tips for Better Guidance</Text>
              </View>
              {[
                'Be specific about your emotions',
                'Describe your current situation',
                'Express what kind of guidance you seek',
              ].map((tip, i) => (
                <View key={i} style={styles.tipRow}>
                  <View style={[styles.tipDot, { backgroundColor: theme.accentWarm }]} />
                  <Text style={[styles.tipText, { color: theme.textSecondary }]}>{tip}</Text>
                </View>
              ))}
            </View>
          </Animated.View>

          {/* ═══════════════ CLOSING VERSE ═══════════════ */}
          <Animated.View style={[styles.section, sectionAnims[6]]}>
            <View style={[styles.closingCard, isDark && { borderWidth: 1, borderColor: theme.border }]}>
              <LinearGradient
                colors={(isDark ? reversedHeader : theme.headerGradient) as unknown as [string, string, string]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.closingGradient}
              >
                <View style={styles.closingDecoTop}>
                  <Text style={[styles.closingDecoChar, { color: theme.onHeroWarm }]}>﷽</Text>
                </View>

                <QuranText
                  text={CLOSING_VERSE.arabic}
                  fontSize={22}
                  lineHeight={40}
                  color="rgba(255,255,255,0.92)"
                  markerColor="rgba(255,255,255,0.92)"
                  style={styles.closingArabic}
                />

                <View style={[styles.closingQuoteLine, { backgroundColor: theme.onHeroWarm + '59' }]} />

                <Text style={styles.closingEnglish}>
                  "Unquestionably, by the remembrance{'\n'}of Allāh hearts are assured."
                </Text>
                <Text style={[styles.closingRef, { color: theme.textOnDarkMuted }]}>Surah Ar-Ra'd · 13:28</Text>
              </LinearGradient>
            </View>
          </Animated.View>
        </View>
      </ScrollView>

      {/* ═══════════════ QURAN VOICE ASSISTANT (mic, above tab bar) ═══════════════ */}
      <View style={[styles.voiceDock, { bottom: insets.bottom + 68 }]}>
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
            setVoiceVisible(true);
          }}
          activeOpacity={0.85}
          accessibilityRole="button"
          accessibilityLabel={t('voice.quranLabel')}
          style={styles.voiceDockBtn}
        >
          <LinearGradient
            colors={theme.actionGradient1}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.voiceDockGradient}
          >
            <Ionicons name="mic" size={26} color="#fff" />
          </LinearGradient>
        </TouchableOpacity>
      </View>

      <QuranVoiceModal visible={voiceVisible} onClose={handleVoiceModalClose} />
    </View>
  );
}

/* ═══════════════════════════════════════════════
   STYLES
   ═══════════════════════════════════════════════ */
const styles = StyleSheet.create({
  container: {
    flex: 1,
  },

  /* ─── Hero ─── */
  heroGradient: {
    paddingHorizontal: 22,
    paddingBottom: 30,
  },

  heroTopBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 24,
  },
  heroDate: {
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  heroTopRight: {
    flexDirection: 'row',
    gap: 6,
  },
  heroGreeting: {
    marginBottom: 24,
  },
  heroGreetingText: {
    fontSize: 28,
    fontWeight: '700',
    color: '#fff',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  heroSubtitle: {
    fontSize: 14.5,
    fontWeight: '400',
    letterSpacing: 0.3,
  },

  /* ─── Guidance Input Card ─── */
  guidanceCard: {
    borderRadius: 20,
    padding: 14,
    ...Platform.select({
      ios: {
        shadowColor: 'rgba(0,0,0,0.12)',
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: 1,
        shadowRadius: 24,
      },
      android: { elevation: 8 },
    }),
  },
  // Dark: no outer card (a box inside a box inside the hero read heavy). The field is a ghost
  // panel on the hero and the button sits directly under it.
  guidanceCardDark: {
    padding: 0,
    backgroundColor: 'transparent',
    ...Platform.select({
      ios: { shadowOpacity: 0 },
      android: { elevation: 0 },
    }),
  },
  guidanceInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 13,
    marginBottom: 10,
  },
  guidanceInputRowDark: {
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 16,
    marginBottom: 12,
  },
  guidanceInput: {
    flex: 1,
    marginLeft: 10,
    fontSize: 15,
    fontWeight: '400',
  },
  guidanceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 13,
    borderRadius: 14,
    gap: 8,
  },
  guidanceBtnText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  errorText: {
    fontSize: 12,
    fontWeight: '500',
    marginHorizontal: 2,
    marginBottom: 8,
  },
  recordingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  recordingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  waveformBars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    height: 16,
  },
  waveBar: {
    width: 3,
    height: 14,
    borderRadius: 1.5,
  },
  recordingContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 8,
    minHeight: 20,
  },
  recordingText: {
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  interimText: {
    fontSize: 15,
    fontWeight: '400',
    fontStyle: 'italic',
    opacity: 0.8,
    flex: 1,
  },

  /* ─── Body ─── */
  body: {
    paddingHorizontal: 20,
    paddingTop: 20,
  },

  /* ─── Stats Strip ─── */
  statsStrip: {
    flexDirection: 'row',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    alignItems: 'center',
    ...Platform.select({
      ios: {
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: 1,
        shadowRadius: 16,
      },
      android: { elevation: 3 },
    }),
  },
  statItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  statIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statTextWrap: {
    flex: 1,
  },
  statLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.2,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  statValue: {
    fontSize: 16,
    fontWeight: '700',
  },
  statUnit: {
    fontSize: 12,
    fontWeight: '500',
  },
  statSub: {
    fontSize: 11,
    marginTop: 1,
  },
  statDivider: {
    width: 1,
    height: 32,
    marginHorizontal: 8,
  },

  /* ─── Resume Card ─── */
  resumeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
  },
  resumeLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  resumeIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  resumeTextWrap: {
    flex: 1,
  },
  resumeTitle: {
    fontSize: 15,
    fontWeight: '600',
    marginBottom: 2,
  },
  resumeSub: {
    fontSize: 13,
  },

  /* ─── Section ─── */
  section: {
    marginBottom: 8,
  },
  sectionHeader: {
    marginBottom: 12,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginBottom: 3,
  },
  sectionSub: {
    fontSize: 13,
    fontWeight: '400',
  },

  /* ─── Divider ─── */
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 12,
    gap: 8,
  },
  dividerDot: {
    width: 3,
    height: 3,
    borderRadius: 1.5,
  },
  dividerLine: {
    width: 40,
    height: 1,
  },

  /* ─── Emotions Grid ─── */
  emotionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    columnGap: 8,
    rowGap: 8,
  },
  emotionCard: {
    width: (width - 40 - 16) / 3,
    alignItems: 'center',
    borderRadius: 14,
    paddingVertical: 14,
    paddingHorizontal: 6,
    borderWidth: 1,
  },
  emotionIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  emotionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },

  /* ─── Ayah Card ─── */
  ayahCard: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  ayahGradient: {
    padding: 26,
  },
  ayahCornerDecor: {
    position: 'absolute',
    top: 16,
    right: 20,
    opacity: 0.7,
  },
  ayahArabic: {
    fontSize: 24,
    lineHeight: 44,
    color: 'rgba(255,255,255,0.95)',
    textAlign: 'right',
    writingDirection: 'rtl',
    marginBottom: 16,
    fontWeight: '500',
    fontFamily: 'AlQalamQuran',
  },
  ayahDividerLine: {
    width: 40,
    height: 1.5,
    marginBottom: 16,
    alignSelf: 'flex-start',
  },
  ayahEnglish: {
    fontSize: 15,
    lineHeight: 25,
    color: 'rgba(255,255,255,0.82)',
    fontStyle: 'italic',
    marginBottom: 10,
    fontWeight: '400',
  },
  ayahUrdu: {
    fontSize: 16,
    lineHeight: 28,
    color: 'rgba(255,255,255,0.7)',
    textAlign: 'right',
    writingDirection: 'rtl',
    fontFamily: 'JameelNooriNastaleeq',
    marginBottom: 16,
  },
  ayahFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  ayahRefPill: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 12,
    gap: 6,
  },
  ayahShareBtn: {
    width: MIN_TOUCH,
    height: MIN_TOUCH,
    alignItems: 'center',
    justifyContent: 'center',
    marginEnd: -8,
    marginStart: 8,
  },
  ayahShareIcon: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.10)',
  },
  ayahRefText: {
    fontSize: 12,
    color: withAlpha(BRAND.cream, 0.85),
    fontWeight: '500',
  },

  /* ─── Quick Actions ─── */
  actionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  actionCard: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 16,
    paddingVertical: 16,
    paddingHorizontal: 6,
    borderWidth: 1,
  },
  actionIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  actionLabel: {
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.2,
  },

  /* ─── Tips ─── */
  tipsCard: {
    borderRadius: 20,
    padding: 20,
    borderWidth: 1,
  },
  tipsIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 16,
  },
  tipsIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipsTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  tipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 10,
  },
  tipDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
    marginTop: 7,
  },
  tipText: {
    fontSize: 14,
    lineHeight: 20,
    flex: 1,
  },

  /* ─── Closing Verse ─── */
  closingCard: {
    borderRadius: 24,
    overflow: 'hidden',
  },
  closingGradient: {
    padding: 32,
    alignItems: 'center',
  },
  closingDecoTop: {
    marginBottom: 20,
    opacity: 0.4,
  },
  closingDecoChar: {
    fontSize: 28,
  },
  closingArabic: {
    fontSize: 22,
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'center',
    lineHeight: 40,
    marginBottom: 16,
    fontWeight: '500',
    fontFamily: 'AlQalamQuran',
  },
  closingQuoteLine: {
    width: 32,
    height: 2,
    borderRadius: 1,
    marginBottom: 16,
  },
  closingEnglish: {
    fontSize: 15,
    color: 'rgba(255,255,255,0.85)',
    textAlign: 'center',
    fontStyle: 'italic',
    lineHeight: 24,
    marginBottom: 12,
  },
  closingRef: {
    fontSize: 12,
    fontWeight: '500',
    letterSpacing: 0.5,
  },

  /* ─── Quran voice assistant mic dock (bottom-right) ─── */
  voiceDock: {
    position: 'absolute',
    right: 18,
    alignItems: 'center',
  },
  voiceDockBtn: {
    borderRadius: 34,
    overflow: 'hidden',
    ...Platform.select({
      ios: {
        shadowColor: BRAND.forest,
        shadowOffset: { width: 0, height: 6 },
        shadowOpacity: 0.45,
        shadowRadius: 18,
      },
      android: { elevation: 10 },
    }),
  },
  voiceDockGradient: {
    width: 62,
    height: 62,
    borderRadius: 31,
    alignItems: 'center',
    justifyContent: 'center',
  },
});