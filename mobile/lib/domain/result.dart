import 'failure.dart';

/// Résultat typé d'un appel : succès ou échec typé, jamais d'exception.
sealed class Result<T> {
  const Result();

  R fold<R>({
    required R Function(T value) ok,
    required R Function(AppFailure failure) err,
  }) =>
      switch (this) {
        Ok<T>(:final value) => ok(value),
        Err<T>(:final failure) => err(failure),
      };

  Result<U> map<U>(U Function(T value) transform) => switch (this) {
        Ok<T>(:final value) => Ok<U>(transform(value)),
        Err<T>(:final failure) => Err<U>(failure),
      };

  bool get isOk => this is Ok<T>;

  /// L'échec, ou `null` en cas de succès.
  AppFailure? get failureOrNull => switch (this) {
        Ok<T>() => null,
        Err<T>(:final failure) => failure,
      };
}

final class Ok<T> extends Result<T> {
  const Ok(this.value);

  final T value;
}

final class Err<T> extends Result<T> {
  const Err(this.failure);

  final AppFailure failure;
}
