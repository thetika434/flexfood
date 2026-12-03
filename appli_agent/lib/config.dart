class Config {
  /// Adresse du serveur FlexFood, donnée au lancement de l'appli :
  ///   flutter run --dart-define=API_URL=http://192.168.1.XX
  /// Par défaut : l'ordinateur hôte vu depuis l'émulateur Android.
  /// Sur un vrai téléphone, utilise l'adresse IP de l'ordinateur (même Wi-Fi).
  static const String urlBackend = String.fromEnvironment(
    'API_URL',
    defaultValue: 'http://10.0.2.2',
  );
}
