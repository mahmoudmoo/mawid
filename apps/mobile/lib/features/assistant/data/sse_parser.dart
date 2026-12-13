import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:mawid/core/network/app_failure.dart';
import 'package:mawid/features/assistant/domain/agent_models.dart';

/// One raw Server-Sent Event: its `event:` name and its `data:` lines joined by `\n`.
@immutable
class SseMessage {
  const SseMessage(this.event, this.data);

  final String event;
  final String data;
}

/// Splits a `text/event-stream` body into events, following the WHATWG parsing rules the app
/// relies on: bytes are decoded as UTF-8 across chunk boundaries (an Arabic letter can be split
/// between two network chunks), lines end in `\n`, `\r\n` or `\r`, several `data:` lines form one
/// value, `:` lines (the API's heartbeat) are comments, and an event is dispatched only at a blank
/// line — a half-received event at the end of a dropped connection is discarded.
Stream<SseMessage> parseSse(Stream<List<int>> bytes) async* {
  var event = '';
  final data = <String>[];
  await for (final line in bytes
      .cast<List<int>>()
      .transform(utf8.decoder)
      .transform(const LineSplitter())) {
    if (line.isEmpty) {
      if (data.isNotEmpty) yield SseMessage(event.isEmpty ? 'message' : event, data.join('\n'));
      event = '';
      data.clear();
      continue;
    }
    if (line.startsWith(':')) continue;
    final colon = line.indexOf(':');
    final field = colon == -1 ? line : line.substring(0, colon);
    var value = colon == -1 ? '' : line.substring(colon + 1);
    if (value.startsWith(' ')) value = value.substring(1);
    switch (field) {
      case 'event':
        event = value;
      case 'data':
        data.add(value);
    }
  }
}

/// Turns a raw event into a typed [AgentEvent], or `null` for an event this app version does not
/// know (a newer API may add some) or cannot read — the chat keeps going without it.
AgentEvent? decodeAgentEvent(SseMessage message) {
  try {
    final Object? data = jsonDecode(message.data);
    return switch (message.event) {
      'meta' when data is Map<String, dynamic> => AgentMetaEvent(
        conversationId: data['conversationId'] as String,
        messageId: data['messageId'] as String,
      ),
      'tool' => AgentToolEvent(AgentToolCall.fromJson(data)),
      'token' when data is String => AgentTokenEvent(data),
      'options' when data is List => AgentOptionsEvent([
        for (final o in data) AgentOption.fromJson(o),
      ]),
      'action' => AgentActionEvent(AgentProposal.fromJson(data)),
      'done' => const AgentDoneEvent(),
      'error' when data is Map<String, dynamic> => AgentErrorEvent(_errorCode(data['code'])),
      _ => null,
    };
  } on Object {
    return null;
  }
}

AppErrorCode _errorCode(Object? wire) {
  final code = AppErrorCode.fromWire(wire is String ? wire : null);
  return code == AppErrorCode.aiTimeout ? code : AppErrorCode.aiUnavailable;
}
