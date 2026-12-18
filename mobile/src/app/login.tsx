import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useLogin } from '@/features/auth/api';
import { AppText, Button, Field, Notice, Screen, Select } from '@/components/ui';
import type { InputHandle } from '@/components/ui/Field';
import { LANGUAGE_NAMES, LANGUAGES, setLanguage, useLanguage, useT } from '@/i18n/store';
import { errorMessage } from '@/lib/api';
import { useBiometricEnrolled, useBiometricLogin, useBiometricSupported } from '@/lib/biometric';
import { radius, usePalette } from '@/lib/theme';

export default function LoginScreen() {
  const t = useT();
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const language = useLanguage();
  const login = useLogin();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const passwordRef = useRef<InputHandle>(null);
  const supported = useBiometricSupported();
  const enrolled = useBiometricEnrolled();
  const biometric = useBiometricLogin(t('bio.prompt'));
  const offered = supported.data === true && enrolled.data === true;
  const prompted = useRef(false);

  // A phone that turned it on asks for the fingerprint / face once as the screen opens; the button asks again.
  useEffect(() => {
    if (!offered || prompted.current) return;
    prompted.current = true;
    biometric.mutate();
  }, [offered, biometric]);

  const submit = () => {
    if (!username.trim() || !password) return;
    login.mutate({ username: username.trim(), password });
  };

  return (
    <Screen maxWidth={440} contentStyle={{ paddingTop: insets.top + 24 }}>
      <View style={styles.brand}>
        <Image source={require('../../assets/logo-mark.png')} style={[styles.logo, { borderColor: palette.border }]} resizeMode="contain" />
        <AppText variant="title">Basaltium</AppText>
        <AppText tone="muted">{t('app.tagline')}</AppText>
      </View>

      <View style={styles.form}>
        <AppText variant="heading">{t('login.title')}</AppText>
        <AppText tone="muted">{t('login.subtitle')}</AppText>
        <Field
          label={t('login.username')}
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <View style={styles.passwordWrap}>
          <Field
            label={t('login.password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry={!showPassword}
            autoCapitalize="none"
            returnKeyType="go"
            inputRef={passwordRef}
            onSubmitEditing={submit}
            right={
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showPassword ? t('login.hidePassword') : t('login.showPassword')}
                onPress={() => setShowPassword((v) => !v)}
                hitSlop={10}
              >
                <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={22} color={palette.muted} />
              </Pressable>
            }
          />
        </View>
        {login.isError ? <Notice>{errorMessage(login.error)}</Notice> : null}
        <Button label={t('login.submit')} icon="log-in-outline" onPress={submit} loading={login.isPending} disabled={!username.trim() || !password} block />
        {offered ? (
          <>
            {biometric.isError ? <Notice>{errorMessage(biometric.error)}</Notice> : null}
            <Button kind="secondary" label={t('bio.signIn')} icon="finger-print-outline" onPress={() => biometric.mutate()} loading={biometric.isPending} block />
          </>
        ) : null}
      </View>

      <Select
        label={t('lang.label')}
        value={language}
        options={LANGUAGES.map((code) => ({ value: code, label: LANGUAGE_NAMES[code] }))}
        onChange={setLanguage}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  brand: { alignItems: 'center', gap: 6, paddingVertical: 12 },
  logo: { width: 72, height: 72, borderRadius: radius.lg, borderWidth: 1, alignItems: 'center', justifyContent: 'center', marginBottom: 6 },
  form: { gap: 14 },
  passwordWrap: { alignSelf: 'stretch' },
});
