import 'package:dio/dio.dart';

/// The adapter for streamed responses, or `null` to keep dio's default. On Android (and in
/// tests) dio's `dart:io` adapter already hands the body over chunk by chunk.
HttpClientAdapter? createStreamingAdapter() => null;
