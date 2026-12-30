# 第三方授權（Third-party licenses）

深潛 DeepDive（`circle_viz.exe`）本身以 [PolyForm Noncommercial License 1.0.0](LICENSE) 授權；
但 exe 裡也包含下列別人寫的元件，它們各自有自己的授權（都允許商業使用），**不受本專案的非商業條款限制**。
依照這些授權的要求，散布 exe 時要附上下面的著作權聲明與授權條文。

DeepDive itself is licensed under the PolyForm Noncommercial License 1.0.0. The components below are
included in the exe under their own (permissive) licenses, which are not restricted by this project's
noncommercial terms. Their copyright notices and license texts are reproduced below as those licenses require.

## 前端（內嵌在 exe 裡）

| 元件 | 版本 | 授權 | 著作權 | 來源 |
|---|---|---|---|---|
| D3.js（`assets/d3.v7.min.js`） | 7.9.2 | ISC | Copyright 2010-2026 Mike Bostock | <https://d3js.org> |

## Rust 套件（編譯進 exe）

有兩種授權可選（「A 或 B」）的套件，本專案採用 MIT。

| 套件 | 版本 | 套件的授權 | 本專案採用 | 著作權 | 來源 |
|---|---|---|---|---|---|
| ascii | 1.1.0 | Apache-2.0 或 MIT | MIT | Copyright (c) 2014 The Rust Project Developers；Copyright (c) 2017 Thomas Bahn and contributors | <https://github.com/tomprogrammer/rust-ascii> |
| chunked_transfer | 1.6.0 | MIT 或 Apache-2.0 | MIT | Copyright (c) 2015 The rust-chunked-transfer Contributors | <https://tangled.org/rwell.org/rust-chunked-transfer> |
| httpdate | 1.0.4 | MIT 或 Apache-2.0 | MIT | Copyright (c) 2016 Pyfisch | <https://github.com/pyfisch/httpdate> |
| itoa | 1.0.19 | MIT 或 Apache-2.0 | MIT | David Tolnay | <https://github.com/dtolnay/itoa> |
| log | 0.4.35 | MIT 或 Apache-2.0 | MIT | Copyright (c) 2014 The Rust Project Developers | <https://github.com/rust-lang/log> |
| memchr | 2.8.4 | Unlicense 或 MIT | MIT | Copyright (c) 2015 Andrew Gallant | <https://github.com/BurntSushi/memchr> |
| same-file | 1.0.6 | Unlicense 或 MIT | MIT | Copyright (c) 2017 Andrew Gallant | <https://github.com/BurntSushi/same-file> |
| serde | 1.0.230 | MIT 或 Apache-2.0 | MIT | Erick Tryzelaar, David Tolnay | <https://github.com/serde-rs/serde> |
| serde_core | 1.0.230 | MIT 或 Apache-2.0 | MIT | Erick Tryzelaar, David Tolnay | <https://github.com/serde-rs/serde> |
| serde_json | 1.0.157 | MIT 或 Apache-2.0 | MIT | （授權檔未列出著作權人） | <https://github.com/serde-rs/json> |
| tiny_http | 0.12.2 | MIT 或 Apache-2.0 | MIT | Copyright (c) 2014-2019 The tiny-http contributors | <https://github.com/tiny-http/tiny-http> |
| walkdir | 2.5.1 | Unlicense 或 MIT | MIT | Copyright (c) 2015 Andrew Gallant | <https://github.com/BurntSushi/walkdir> |
| winapi-util | 0.1.11 | Unlicense 或 MIT | MIT | Copyright (c) 2017 Andrew Gallant | <https://github.com/BurntSushi/winapi-util> |
| windows-sys | 0.59.0 | MIT 或 Apache-2.0 | MIT | Copyright (c) Microsoft Corporation. | <https://github.com/microsoft/windows-rs> |
| windows-targets | 0.52.6 | MIT 或 Apache-2.0 | MIT | Copyright (c) Microsoft Corporation. | <https://github.com/microsoft/windows-rs> |
| windows_x86_64_gnu | 0.52.6 | MIT 或 Apache-2.0 | MIT | Copyright (c) Microsoft Corporation. | <https://github.com/microsoft/windows-rs> |
| zmij | 1.0.23 | MIT | MIT | David Tolnay | <https://github.com/dtolnay/zmij> |
| Rust 標準函式庫（std） | 隨編譯器 | MIT 或 Apache-2.0 | MIT | The Rust Project Developers | <https://github.com/rust-lang/rust> |

只在編譯時使用、不會包含在 exe 裡的套件（serde_derive、proc-macro2、quote、syn、unicode-ident）沒有列在這裡。
清單由 `cargo tree -e normal --target x86_64-pc-windows-gnu` 與 `cargo metadata` 整理；更新相依套件後請一併更新這份清單。

## ISC License（D3.js）

```
Copyright 2010-2026 Mike Bostock

Permission to use, copy, modify, and/or distribute this software for any purpose
with or without fee is hereby granted, provided that the above copyright notice
and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES WITH
REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF MERCHANTABILITY AND
FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR ANY SPECIAL, DIRECT,
INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS
OF USE, DATA OR PROFITS, WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER
TORTIOUS ACTION, ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF
THIS SOFTWARE.
```

## MIT License（上表所有 Rust 套件）

每個套件的著作權人見上表。

```
Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
