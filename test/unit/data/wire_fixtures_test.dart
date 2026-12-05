import 'dart:convert';
import 'dart:io';

import 'package:ai_assistant/core/network/sse_parser.dart';
import 'package:ai_assistant/data/models/wire_contract.dart';
import 'package:ai_assistant/domain/entities/chat_message.dart';
import 'package:ai_assistant/domain/entities/stream_event.dart';
import 'package:flutter_test/flutter_test.dart';

/// Shared with the gateway tests: gateway/contract/wire_v1_fixtures.json.
void main() {
  final Map<String, Object?> fixtures = jsonDecode(
    File('gateway/contract/wire_v1_fixtures.json').readAsStringSync(),
  ) as Map<String, Object?>;
  final List<Object?> events = fixtures['events']! as List<Object?>;
  final Map<String, Object?> requests =
      fixtures['requests']! as Map<String, Object?>;

  test('fixtures are version 1 and non-empty', () {
    expect(fixtures['version'], 1);
    expect(events, isNotEmpty);
  });

  group('events decode as the fixtures say', () {
    for (final Object? raw in events) {
      final Map<String, Object?> fixture = raw! as Map<String, Object?>;
      test(fixture['name']! as String, () {
        final Map<String, Object?> sse =
            fixture['sse']! as Map<String, Object?>;
        final SseMessage message = SseMessage(
          event: (sse['event'] as String?) ?? SseMessage.defaultEvent,
          data: sse['data']! as String,
        );
        _expectEvent(
          decodeStreamEvent(message),
          fixture['expect']! as Map<String, Object?>,
        );
      });
    }
  });

  group('valid request fixtures match what the app sends', () {
    for (final Object? raw in requests['valid']! as List<Object?>) {
      final Map<String, Object?> fixture = raw! as Map<String, Object?>;
      test(fixture['name']! as String, () {
        final Map<String, Object?> body =
            fixture['body']! as Map<String, Object?>;
        expect(
          body.keys,
          everyElement(isIn(<String>['conversationId', 'locale', 'messages'])),
        );
        expect(body['conversationId'], isA<String>());
        final List<Object?> messages = body['messages']! as List<Object?>;
        expect(messages, isNotEmpty);
        for (final Object? m in messages) {
          final Map<String, Object?> msg = m! as Map<String, Object?>;
          expect(msg.keys.toSet(), <String>{'role', 'content'});
          expect(<String>['user', 'assistant'], contains(msg['role']));
          expect(msg['content'], isNotEmpty);
        }
      });
    }
  });
}

void _expectEvent(StreamEvent? actual, Map<String, Object?> want) {
  final Object? type = want['type'];
  switch (type) {
    case 'ignored':
      expect(actual, isNull);
    case 'token':
      {
        expect(actual, isA<TokenEvent>());
        expect((actual! as TokenEvent).text, want['text']);
      }
    case 'sources':
      {
        expect(actual, isA<SourcesEvent>());
        final List<SourceReference> got = (actual! as SourcesEvent).sources;
        final List<Object?> exp = want['sources']! as List<Object?>;
        expect(got.length, exp.length);
        for (var i = 0; i < exp.length; i++) {
          final Map<String, Object?> w = exp[i]! as Map<String, Object?>;
          expect(got[i].id, w['id']);
          expect(got[i].title, w['title']);
          expect(got[i].uri, w['uri']);
          expect(got[i].snippet, w['snippet']);
        }
      }
    case 'error':
      {
        expect(actual, isA<ErrorEvent>());
        final StreamFailure failure = (actual! as ErrorEvent).failure;
        expect(failure.code.name, want['code']);
        expect(failure.message, want['message']);
        final int? ms = want['retryAfterMs'] as int?;
        expect(
          failure.retryAfter,
          ms == null ? isNull : Duration(milliseconds: ms),
        );
      }
    case 'done':
      {
        expect(actual, isA<DoneEvent>());
        expect((actual! as DoneEvent).finishReason.name, want['finishReason']);
      }
    default:
      fail('Unknown expectation type: $type');
  }
}
