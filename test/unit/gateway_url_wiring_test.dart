import 'package:ai_assistant/bootstrap.dart';
import 'package:ai_assistant/domain/gateway_url_store.dart';
import 'package:ai_assistant/presentation/providers/gateway_url_providers.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  ProviderContainer makeContainer(InMemoryGatewayUrlStore store) {
    final ProviderContainer container = ProviderContainer(
      overrides: <Override>[
        gatewayUrlStoreProvider.overrideWithValue(store),
        ...productionOverrides(),
      ],
    );
    addTearDown(container.dispose);
    return container;
  }

  test('a saved address becomes the HTTP client base URL, reset undoes it', () {
    final InMemoryGatewayUrlStore store = InMemoryGatewayUrlStore();
    final ProviderContainer container = makeContainer(store);
    final String builtIn = container.read(dioProvider).options.baseUrl;

    expect(
      container.read(gatewayUrlProvider.notifier).save('https://gw.example.com/'),
      isTrue,
    );
    expect(store.url, 'https://gw.example.com');
    expect(
      container.read(dioProvider).options.baseUrl,
      'https://gw.example.com',
    );

    container.read(gatewayUrlProvider.notifier).reset();
    expect(store.url, isNull);
    expect(container.read(dioProvider).options.baseUrl, builtIn);
  });

  test('an invalid address is refused and nothing changes', () {
    final InMemoryGatewayUrlStore store = InMemoryGatewayUrlStore();
    final ProviderContainer container = makeContainer(store);
    final String builtIn = container.read(dioProvider).options.baseUrl;

    expect(
      container.read(gatewayUrlProvider.notifier).save('not an address'),
      isFalse,
    );
    expect(store.url, isNull);
    expect(container.read(gatewayUrlProvider), isNull);
    expect(container.read(dioProvider).options.baseUrl, builtIn);
  });

  test('a previously saved address is used from the start', () {
    final ProviderContainer container = makeContainer(
      InMemoryGatewayUrlStore('https://saved.example.com'),
    );
    expect(
      container.read(dioProvider).options.baseUrl,
      'https://saved.example.com',
    );
  });
}
