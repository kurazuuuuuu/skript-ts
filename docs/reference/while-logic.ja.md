# while の条件の論理

[対応サブセット](../reference.ja.md)の一部です。

`whileLoop()` には、`and()`、`or()`、`not()` で組み合わせた条件も渡せます。中核の
機能で、本家 Skript 2.17.1 で確かめました。

```ts
whileLoop(and(lessThan(tries, 10), or(not(isSet(place)), equals(place, "water"))), [
  add(tries, 1),
  // 別の場所を探す
]);
```

`if` の `and()` は `.sk` では 2 つの節に分かれますが、ループではそれができません。
Skript には「かつ」の条件もありませんが、真偽値のリストは比べられます。

```
while ((whether {_a} is 1) and (whether {_b} is 2)) is true:
```

- 結果が決まったところで止まります。TypeScript やエンジンと同じです。`and(a, b)` で
  `a` が偽なら、`b` の中の関数は呼ばれません。
- `.sk` では、`and()` や `or()` を囲む `not()` は、中のそれぞれの条件に移ります。
  `(…) is false` は「どれかが偽」の意味になり、「全体が偽」にはならないためです。
- `not(chance(p))` もループの頭では使えます。`if` では、今までどおり `else` が要ります。
- `and()` と `or()` の無い条件の書き方は、今までと変わりません。
- 本文に `wait()` が無いと、すべての回が 1 ティックの中で動きます。終わらないループは
  サーバーを止めます。

見本は `examples/whilelogic.ts` で、同じ名前の動作テストが、両方のランタイムで
回った回数を比べています。
