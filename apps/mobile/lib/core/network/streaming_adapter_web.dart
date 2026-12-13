import 'dart:async';
import 'dart:js_interop';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:web/web.dart' as web;

/// The adapter for streamed responses on the web: [FetchStreamingAdapter].
HttpClientAdapter? createStreamingAdapter() => FetchStreamingAdapter();

/// Response headers the app reads; `fetch` exposes no simple way to list them all.
const _exposedHeaders = ['content-type', 'x-request-id', 'retry-after'];

/// A dio adapter on `fetch` that hands the response body over as it arrives.
///
/// dio's browser adapter uses `XMLHttpRequest` with an `arraybuffer` body, which only completes
/// when the whole response is in, so the assistant's Server-Sent Events would all show at once
/// after the answer is finished. `fetch` exposes the body as a `ReadableStream` instead. It is
/// used only by the streaming client; dio's interceptors (request id, bearer token, refresh on
/// 401) run unchanged on top of it.
///
/// Credentials are omitted: the app authenticates with a bearer token (ADR 0003), never a cookie.
class FetchStreamingAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async {
    final abort = web.AbortController();
    unawaited(cancelFuture?.then((_) => abort.abort()));

    final headers = web.Headers();
    options.headers.forEach((name, value) {
      if (value != null) headers.append(name, '$value');
    });
    final body = requestStream == null ? null : await _collect(requestStream);

    final web.Response response;
    try {
      response =
          await web.window
              .fetch(
                options.uri.toString().toJS,
                web.RequestInit(
                  method: options.method,
                  headers: headers,
                  body: body?.toJS,
                  credentials: 'omit',
                  signal: abort.signal,
                ),
              )
              .toDart;
    } on Object catch (error) {
      // Offline, DNS, CORS rejection: `fetch` rejects without a response.
      throw DioException.connectionError(
        requestOptions: options,
        reason: 'fetch failed',
        error: error,
      );
    }

    return ResponseBody(
      _read(response, abort),
      response.status,
      statusMessage: response.statusText,
      headers: {
        for (final name in _exposedHeaders)
          if (response.headers.get(name) case final value?) name: [value],
      },
    );
  }

  Stream<Uint8List> _read(web.Response response, web.AbortController abort) async* {
    final stream = response.body;
    if (stream == null) return;
    final reader = stream.getReader() as web.ReadableStreamDefaultReader;
    var finished = false;
    try {
      while (true) {
        final chunk = await reader.read().toDart;
        if (chunk.done) {
          finished = true;
          return;
        }
        final value = chunk.value;
        if (value != null) yield (value as JSUint8Array).toDart;
      }
    } finally {
      // The listener cancelled early (screen closed): stop the download too.
      if (!finished) abort.abort();
    }
  }

  static Future<Uint8List> _collect(Stream<Uint8List> stream) async {
    final builder = BytesBuilder(copy: false);
    await stream.forEach(builder.add);
    return builder.takeBytes();
  }

  @override
  void close({bool force = false}) {}
}
