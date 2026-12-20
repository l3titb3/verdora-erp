#!/usr/bin/env bash
# Dựng dwgread.exe (LibreDWG 0.13.3) cho Windows, có bản vá chữ Unicode trong JSON.
#
# Lý do: bản Windows chính thức 0.13.3 ghi chuỗi Unicode bằng fprintf "%ls", chữ tiếng Việt
# có dấu (ký tự trên U+00FF) bị cắt: "CHI TIẾT" thành "CHI TI". Bản vá đưa về cách ghi UTF-8
# thủ công như bản Linux (tương đương sửa lỗi GH #655 của LibreDWG ở nhánh master).
#
# Chạy trên Ubuntu (máy dựng, không phải máy chủ phần mềm):
#   sudo apt-get install -y gcc-mingw-w64-x86-64 win-iconv-mingw-w64-dev
#   bash scripts/libredwg/build-windows.sh /đường/dẫn/libredwg-0.13.3.tar.xz
# Kết quả: dwgread.exe chạy độc lập (chỉ cần DLL có sẵn của Windows), chép đè vào tools\libredwg.
set -euo pipefail
SRC_TAR=${1:?Cần đường dẫn libredwg-0.13.3.tar.xz}
HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
tar -xf "$SRC_TAR" -C "$WORK"
cd "$WORK/libredwg-0.13.3"
patch -p1 < "$HERE/out_json-utf8.patch"
./configure --host=x86_64-w64-mingw32 --disable-shared --enable-static --disable-python --disable-bindings \
  --enable-release LDFLAGS=-static am_cv_func_iconv=yes am_cv_lib_iconv=yes LIBICONV=-liconv LTLIBICONV=-liconv
make -j"$(nproc)" -C src
make -C programs dwgread.exe
GCCLIB=$(dirname "$(x86_64-w64-mingw32-gcc -print-libgcc-file-name)")
x86_64-w64-mingw32-gcc -static -O2 -o dwgread-full.exe programs/dwgread.o src/.libs/libredwg.a \
  /usr/x86_64-w64-mingw32/lib/libiconv.a "$GCCLIB/libssp.a" -lm
x86_64-w64-mingw32-strip -o "$OLDPWD/dwgread.exe" dwgread-full.exe
echo "Xong: $OLDPWD/dwgread.exe"
