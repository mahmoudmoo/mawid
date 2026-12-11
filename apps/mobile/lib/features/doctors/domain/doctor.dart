import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';

/// A specialty of the catalogue (`GET /specialties`), with both display names.
@immutable
class Specialty {
  const Specialty({required this.key, required this.nameEn, required this.nameAr});

  factory Specialty.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final key = json['key'];
      final nameEn = json['nameEn'];
      final nameAr = json['nameAr'];
      if (key is String && nameEn is String && nameAr is String) {
        return Specialty(key: key, nameEn: nameEn, nameAr: nameAr);
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed specialty payload');
  }

  final String key;
  final String nameEn;
  final String nameAr;

  String name(String languageCode) => languageCode == 'ar' ? nameAr : nameEn;

  @override
  bool operator ==(Object other) => other is Specialty && other.key == key;

  @override
  int get hashCode => key.hashCode;
}

/// A doctor as patients see them (`GET /doctors`, `GET /doctors/:id`).
@immutable
class Doctor {
  const Doctor({
    required this.id,
    required this.nameEn,
    required this.nameAr,
    required this.specialty,
    required this.feeEgp,
    required this.visitMinutes,
    required this.ratingAvg,
    required this.ratingCount,
  });

  factory Doctor.fromJson(Object? json) {
    if (json is Map<String, dynamic>) {
      final id = json['id'];
      final nameEn = json['nameEn'];
      final nameAr = json['nameAr'];
      final fee = json['feeEgp'];
      final visit = json['visitMinutes'];
      final avg = json['ratingAvg'];
      final count = json['ratingCount'];
      if (id is String &&
          nameEn is String &&
          nameAr is String &&
          fee is int &&
          visit is int &&
          avg is num &&
          count is int) {
        return Doctor(
          id: id,
          nameEn: nameEn,
          nameAr: nameAr,
          specialty: Specialty.fromJson(json['specialty']),
          feeEgp: fee,
          visitMinutes: visit,
          ratingAvg: avg.toDouble(),
          ratingCount: count,
        );
      }
    }
    throw const AppFailure(code: AppErrorCode.unknown, message: 'Malformed doctor payload');
  }

  final String id;
  final String nameEn;
  final String nameAr;
  final Specialty specialty;
  final int feeEgp;
  final int visitMinutes;
  final double ratingAvg;
  final int ratingCount;

  String name(String languageCode) => languageCode == 'ar' ? nameAr : nameEn;

  /// Up to two initials for the avatar, skipping the title ("Dr." / "د.").
  String initials(String languageCode) {
    final parts =
        name(
          languageCode,
        ).split(RegExp(r'\s+')).where((p) => p.isNotEmpty && !p.endsWith('.')).toList();
    if (parts.isEmpty) return '?';
    return parts.take(2).map((p) => String.fromCharCode(p.runes.first)).join().toUpperCase();
  }
}
