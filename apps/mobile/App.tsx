import React, { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
import { Baloo2_700Bold } from '@expo-google-fonts/baloo-2';
import {
  Poppins_500Medium,
  Poppins_600SemiBold,
} from '@expo-google-fonts/poppins';
import { Inter_400Regular } from '@expo-google-fonts/inter';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from './src/auth/AuthContext';
import { ActivityScreen } from './src/screens/ActivityScreen';
import { BeaversJourneyScreen } from './src/screens/BeaversJourneyScreen';
import { FacilitatorScreen } from './src/screens/FacilitatorScreen';
import { HomeScreen } from './src/screens/HomeScreen';
import { LeaderboardScreen } from './src/screens/LeaderboardScreen';
import { LessonScreen } from './src/screens/LessonScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { OnboardingScreen } from './src/screens/OnboardingScreen';
import { ProfileScreen } from './src/screens/ProfileScreen';
import { PuzzleScreen } from './src/screens/PuzzleScreen';
import { RecordScreen } from './src/screens/RecordScreen';
import { SachetStoryboard } from './src/screens/SachetStoryboard';
import { colors } from './src/theme';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

function StudentTabs() {
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.forestGreen,
        tabBarInactiveTintColor: colors.midGrey,
        tabBarStyle: {
          height: 64,
          paddingBottom: 8,
          paddingTop: 6,
          backgroundColor: colors.white,
          borderTopColor: colors.border,
        },
        tabBarIcon: ({ color, size }) => {
          const iconMap: Record<string, keyof typeof Ionicons.glyphMap> = {
            Home: 'home-outline',
            Record: 'camera-outline',
            Activity: 'calendar-outline',
            Ranks: 'trophy-outline',
          };
          return (
            <Ionicons
              name={iconMap[route.name] ?? 'ellipse-outline'}
              size={size}
              color={color}
            />
          );
        },
      })}
    >
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Record" component={RecordScreen} />
      <Tab.Screen name="Activity" component={ActivityScreen} />
      <Tab.Screen name="Ranks" component={LeaderboardScreen} />
    </Tab.Navigator>
  );
}

function RootNavigator() {
  const { user, consent, isLoading } = useAuth();
  const [seenStoryboard, setSeenStoryboard] = useState(false);
  const [launchStarterPuzzle, setLaunchStarterPuzzle] = useState(false);

  if (isLoading) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.offWhite,
        }}
      >
        <ActivityIndicator size="large" color={colors.forestGreen} />
      </View>
    );
  }

  if (!user) {
    if (!seenStoryboard) {
      return <SachetStoryboard onDone={() => setSeenStoryboard(true)} />;
    }
    return <LoginScreen />;
  }

  if (user.role === 'FACILITATOR') {
    return <FacilitatorScreen />;
  }

  const needsOnboarding =
    !user.firstName ||
    !user.username ||
    !user.cohortId ||
    !consent?.accepted ||
    consent?.needsReconsent;

  if (user.role === 'STUDENT' && needsOnboarding) {
    return (
      <OnboardingScreen
        onStartStarterPuzzle={() => setLaunchStarterPuzzle(true)}
      />
    );
  }

  return (
    <Stack.Navigator
      initialRouteName={launchStarterPuzzle ? 'Puzzle' : 'MainTabs'}
    >
      <Stack.Screen
        name="MainTabs"
        component={StudentTabs}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Lesson"
        component={LessonScreen}
        options={{ title: 'Lesson', headerTintColor: colors.deepGreen }}
      />
      <Stack.Screen
        name="Puzzle"
        component={PuzzleScreen}
        options={{ title: 'Chess Practice', headerTintColor: colors.deepGreen }}
      />
      <Stack.Screen
        name="Profile"
        component={ProfileScreen}
        options={{ title: 'Profile & Settings', headerTintColor: colors.deepGreen }}
      />
      <Stack.Screen
        name="BeaversJourney"
        component={BeaversJourneyScreen}
        options={{ title: "Beaver's Journey", headerTintColor: colors.deepGreen }}
      />
    </Stack.Navigator>
  );
}

export default function App() {
  const [fontsLoaded] = useFonts({
    Baloo2_700Bold,
    Poppins_500Medium,
    Poppins_600SemiBold,
    Inter_400Regular,
  });

  if (!fontsLoaded) {
    return (
      <View
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.offWhite,
        }}
      >
        <ActivityIndicator size="large" color={colors.forestGreen} />
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <AuthProvider>
        <NavigationContainer>
          <StatusBar style="dark" />
          <RootNavigator />
        </NavigationContainer>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
