// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'health_response.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_HealthResponse _$HealthResponseFromJson(Map<String, dynamic> json) => _HealthResponse(
  status: json['status'] as String,
  version: json['version'] as String,
  uptime: json['uptime'] as num,
);

Map<String, dynamic> _$HealthResponseToJson(_HealthResponse instance) => <String, dynamic>{
  'status': instance.status,
  'version': instance.version,
  'uptime': instance.uptime,
};
