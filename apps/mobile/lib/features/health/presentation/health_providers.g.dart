// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'health_providers.dart';

// **************************************************************************
// RiverpodGenerator
// **************************************************************************

String _$healthHash() => r'0897515c7c5a70f112f6680886cc7c7275a0e5be';

/// Latest `GET /health` result for the debug API-status screen. Auto-disposed so reopening the
/// screen always asks the server again.
///
/// Copied from [health].
@ProviderFor(health)
final healthProvider = AutoDisposeFutureProvider<HealthResponse>.internal(
  health,
  name: r'healthProvider',
  debugGetCreateSourceHash: const bool.fromEnvironment('dart.vm.product') ? null : _$healthHash,
  dependencies: null,
  allTransitiveDependencies: null,
);

@Deprecated('Will be removed in 3.0. Use Ref instead')
// ignore: unused_element
typedef HealthRef = AutoDisposeFutureProviderRef<HealthResponse>;
// ignore_for_file: type=lint
// ignore_for_file: subtype_of_sealed_class, invalid_use_of_internal_member, invalid_use_of_visible_for_testing_member, deprecated_member_use_from_same_package
