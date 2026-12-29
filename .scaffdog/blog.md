---
name: blog
root: src/content/blog/drafts
output: .
questions:
  slug: 記事のスラッグ
  title: 記事タイトル
  date: 日付（YYYY-MM-DD）
---

# `{{ inputs.slug }}.mdx`

```mdx
---
title: >-
  {{ inputs.title }}
excerpt: >-
  公開前に記事の要約を書く。
tags: []
date: {{ inputs.date }}
---

## はじめに

## 試したこと

## わかったこと

## まとめ
```
