#include "server-qr.h"

#include <algorithm>
#include <cstdint>
#include <cstdlib>

// QR code encoder after ISO/IEC 18004, limited to what a link needs: byte mode, error correction level L, versions 1-10

namespace {

constexpr int MAX_VERSION = 10;
// per version 1-10, level L
constexpr int ECC_PER_BLOCK[MAX_VERSION + 1] = {0, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18};
constexpr int BLOCKS[MAX_VERSION + 1]        = {0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4};
constexpr int FORMAT_LEVEL_L = 1;

int raw_modules(int ver) {
    int n = (16 * ver + 128) * ver + 64;
    if (ver >= 2) {
        const int align = ver / 7 + 2;
        n -= (25 * align - 10) * align - 55;
        if (ver >= 7) {
            n -= 36;
        }
    }
    return n;
}

int data_codewords(int ver) {
    return raw_modules(ver) / 8 - ECC_PER_BLOCK[ver] * BLOCKS[ver];
}

uint8_t gf_mul(uint8_t x, uint8_t y) {
    int z = 0;
    for (int i = 7; i >= 0; i--) {
        z = (z << 1) ^ ((z >> 7) * 0x11D);
        z ^= ((y >> i) & 1) * x;
    }
    return (uint8_t) z;
}

std::vector<uint8_t> rs_divisor(int degree) {
    std::vector<uint8_t> result(degree, 0);
    result[degree - 1] = 1;
    uint8_t root = 1;
    for (int i = 0; i < degree; i++) {
        for (int j = 0; j < degree; j++) {
            result[j] = gf_mul(result[j], root);
            if (j + 1 < degree) {
                result[j] ^= result[j + 1];
            }
        }
        root = gf_mul(root, 0x02);
    }
    return result;
}

std::vector<uint8_t> rs_remainder(const std::vector<uint8_t> & data, const std::vector<uint8_t> & divisor) {
    std::vector<uint8_t> result(divisor.size(), 0);
    for (uint8_t b : data) {
        const uint8_t factor = b ^ result[0];
        result.erase(result.begin());
        result.push_back(0);
        for (size_t i = 0; i < result.size(); i++) {
            result[i] ^= gf_mul(divisor[i], factor);
        }
    }
    return result;
}

struct matrix {
    int size;
    std::vector<std::vector<bool>> dark;
    std::vector<std::vector<bool>> function;

    explicit matrix(int ver) : size(ver * 4 + 17), dark(size, std::vector<bool>(size)), function(size, std::vector<bool>(size)) {}

    void set(int x, int y, bool value) {
        dark[y][x]     = value;
        function[y][x] = true;
    }

    void finder(int cx, int cy) {
        for (int dy = -4; dy <= 4; dy++) {
            for (int dx = -4; dx <= 4; dx++) {
                const int dist = std::max(std::abs(dx), std::abs(dy));
                const int x = cx + dx, y = cy + dy;
                if (x >= 0 && x < size && y >= 0 && y < size) {
                    set(x, y, dist != 2 && dist != 4);
                }
            }
        }
    }

    void alignment(int cx, int cy) {
        for (int dy = -2; dy <= 2; dy++) {
            for (int dx = -2; dx <= 2; dx++) {
                set(cx + dx, cy + dy, std::max(std::abs(dx), std::abs(dy)) != 1);
            }
        }
    }

    void format(int mask) {
        const int data = FORMAT_LEVEL_L << 3 | mask;
        int rem = data;
        for (int i = 0; i < 10; i++) {
            rem = (rem << 1) ^ ((rem >> 9) * 0x537);
        }
        const int bits = (data << 10 | rem) ^ 0x5412;
        auto bit = [bits](int i) { return ((bits >> i) & 1) != 0; };
        for (int i = 0; i <= 5; i++) {
            set(8, i, bit(i));
        }
        set(8, 7, bit(6));
        set(8, 8, bit(7));
        set(7, 8, bit(8));
        for (int i = 9; i < 15; i++) {
            set(14 - i, 8, bit(i));
        }
        for (int i = 0; i < 8; i++) {
            set(size - 1 - i, 8, bit(i));
        }
        for (int i = 8; i < 15; i++) {
            set(8, size - 15 + i, bit(i));
        }
        set(8, size - 8, true);
    }

    void version(int ver) {
        if (ver < 7) {
            return;
        }
        int rem = ver;
        for (int i = 0; i < 12; i++) {
            rem = (rem << 1) ^ ((rem >> 11) * 0x1F25);
        }
        const long bits = (long) ver << 12 | rem;
        for (int i = 0; i < 18; i++) {
            const bool bit = ((bits >> i) & 1) != 0;
            const int a = size - 11 + i % 3, b = i / 3;
            set(a, b, bit);
            set(b, a, bit);
        }
    }

    void patterns(int ver) {
        for (int i = 0; i < size; i++) {
            set(6, i, i % 2 == 0);
            set(i, 6, i % 2 == 0);
        }
        finder(3, 3);
        finder(size - 4, 3);
        finder(3, size - 4);
        if (ver >= 2) {
            const int count = ver / 7 + 2;
            const int step  = (ver * 4 + count * 2 + 1) / (count * 2 - 2) * 2;
            std::vector<int> pos = {6};
            for (int p = size - 7; (int) pos.size() < count; p -= step) {
                pos.insert(pos.begin() + 1, p);
            }
            for (int i = 0; i < count; i++) {
                for (int j = 0; j < count; j++) {
                    const bool corner = (i == 0 && j == 0) || (i == 0 && j == count - 1) || (i == count - 1 && j == 0);
                    if (!corner) {
                        alignment(pos[i], pos[j]);
                    }
                }
            }
        }
        format(0);
        version(ver);
    }

    // the zigzag from the bottom right corner, two columns at a time, skipping the vertical timing pattern
    void codewords(const std::vector<uint8_t> & data) {
        size_t i = 0;
        for (int right = size - 1; right >= 1; right -= 2) {
            if (right == 6) {
                right = 5;
            }
            for (int vert = 0; vert < size; vert++) {
                for (int j = 0; j < 2; j++) {
                    const int x = right - j;
                    const bool upward = ((right + 1) & 2) == 0;
                    const int y = upward ? size - 1 - vert : vert;
                    if (!function[y][x] && i < data.size() * 8) {
                        dark[y][x] = ((data[i >> 3] >> (7 - (i & 7))) & 1) != 0;
                        i++;
                    }
                }
            }
        }
    }

    void apply_mask(int mask) {
        for (int y = 0; y < size; y++) {
            for (int x = 0; x < size; x++) {
                bool invert = false;
                switch (mask) {
                    case 0: invert = (x + y) % 2 == 0; break;
                    case 1: invert = y % 2 == 0; break;
                    case 2: invert = x % 3 == 0; break;
                    case 3: invert = (x + y) % 3 == 0; break;
                    case 4: invert = (x / 3 + y / 2) % 2 == 0; break;
                    case 5: invert = x * y % 2 + x * y % 3 == 0; break;
                    case 6: invert = (x * y % 2 + x * y % 3) % 2 == 0; break;
                    case 7: invert = ((x + y) % 2 + x * y % 3) % 2 == 0; break;
                }
                if (invert && !function[y][x]) {
                    dark[y][x] = !dark[y][x];
                }
            }
        }
    }

    // the standard's four penalty rules: long runs, 2x2 blocks, finder-like patterns, dark/light balance
    long penalty() const {
        long result = 0;
        for (int pass = 0; pass < 2; pass++) {
            for (int a = 0; a < size; a++) {
                int run = 0;
                bool last = false;
                std::vector<bool> line(size);
                for (int b = 0; b < size; b++) {
                    const bool v = pass == 0 ? dark[a][b] : dark[b][a];
                    line[b] = v;
                    if (b > 0 && v == last) {
                        run++;
                        if (run == 5) {
                            result += 3;
                        } else if (run > 5) {
                            result++;
                        }
                    } else {
                        run = 1;
                        last = v;
                    }
                }
                // 1:1:3:1:1 with 4 light modules on one side; past the edge counts as light
                auto at = [&](int i) { return i >= 0 && i < size && line[i]; };
                for (int b = 0; b + 7 <= size; b++) {
                    const bool core = at(b) && !at(b + 1) && at(b + 2) && at(b + 3) && at(b + 4) && !at(b + 5) && at(b + 6);
                    if (!core) {
                        continue;
                    }
                    const bool before = !at(b - 1) && !at(b - 2) && !at(b - 3) && !at(b - 4);
                    const bool after  = !at(b + 7) && !at(b + 8) && !at(b + 9) && !at(b + 10);
                    if (before || after) {
                        result += 40;
                    }
                }
            }
        }
        for (int y = 0; y + 1 < size; y++) {
            for (int x = 0; x + 1 < size; x++) {
                const bool v = dark[y][x];
                if (v == dark[y][x + 1] && v == dark[y + 1][x] && v == dark[y + 1][x + 1]) {
                    result += 3;
                }
            }
        }
        long total = 0;
        for (const auto & row : dark) {
            total += std::count(row.begin(), row.end(), true);
        }
        const long cells = (long) size * size;
        const long k = (std::abs(total * 20 - cells * 10) + cells - 1) / cells - 1;
        return result + k * 10;
    }
};

} // namespace

std::vector<std::vector<bool>> server_qr_encode(const std::string & text, int mask) {
    int ver = 1;
    // mode, length (8 bits up to version 9, 16 from 10), data
    auto bits_needed = [&](int v) { return 4 + (v < 10 ? 8 : 16) + 8 * (int) text.size(); };
    while (ver <= MAX_VERSION && bits_needed(ver) > data_codewords(ver) * 8) {
        ver++;
    }
    if (ver > MAX_VERSION) {
        return {};
    }

    std::vector<bool> bits;
    auto append = [&](uint32_t value, int count) {
        for (int i = count - 1; i >= 0; i--) {
            bits.push_back(((value >> i) & 1) != 0);
        }
    };
    append(0x4, 4);
    append((uint32_t) text.size(), ver < 10 ? 8 : 16);
    for (unsigned char c : text) {
        append(c, 8);
    }
    const size_t capacity = (size_t) data_codewords(ver) * 8;
    append(0, (int) std::min<size_t>(4, capacity - bits.size()));
    append(0, (int) ((8 - bits.size() % 8) % 8));
    for (uint8_t pad = 0xEC; bits.size() < capacity; pad ^= 0xEC ^ 0x11) {
        append(pad, 8);
    }
    std::vector<uint8_t> data(bits.size() / 8);
    for (size_t i = 0; i < bits.size(); i++) {
        data[i >> 3] |= (uint8_t) (bits[i] << (7 - (i & 7)));
    }

    // split into blocks, add each block's error correction, then interleave
    const int blocks      = BLOCKS[ver];
    const int ecc_len     = ECC_PER_BLOCK[ver];
    const int raw         = raw_modules(ver) / 8;
    const int short_count = blocks - raw % blocks;
    const int short_len   = raw / blocks;
    const auto divisor    = rs_divisor(ecc_len);
    std::vector<std::vector<uint8_t>> parts;
    for (int i = 0, k = 0; i < blocks; i++) {
        const int len = short_len - ecc_len + (i < short_count ? 0 : 1);
        std::vector<uint8_t> part(data.begin() + k, data.begin() + k + len);
        k += len;
        const auto ecc = rs_remainder(part, divisor);
        if (i < short_count) {
            part.push_back(0);
        }
        part.insert(part.end(), ecc.begin(), ecc.end());
        parts.push_back(std::move(part));
    }
    std::vector<uint8_t> all;
    for (size_t i = 0; i < parts[0].size(); i++) {
        for (int j = 0; j < blocks; j++) {
            if ((int) i != short_len - ecc_len || j >= short_count) {
                all.push_back(parts[j][i]);
            }
        }
    }

    matrix m(ver);
    m.patterns(ver);
    m.codewords(all);
    if (mask < 0) {
        long best = -1;
        for (int i = 0; i < 8; i++) {
            m.apply_mask(i);
            m.format(i);
            const long p = m.penalty();
            if (best < 0 || p < best) {
                best = p;
                mask = i;
            }
            m.apply_mask(i);
        }
    }
    m.apply_mask(mask);
    m.format(mask);
    return m.dark;
}

std::vector<std::string> server_qr_lines(const std::string & text) {
    const auto modules = server_qr_encode(text);
    if (modules.empty()) {
        return {};
    }
    constexpr int QUIET = 2;
    const int size = (int) modules.size();
    auto dark = [&](int x, int y) {
        x -= QUIET;
        y -= QUIET;
        return x >= 0 && y >= 0 && x < size && y < size && modules[y][x];
    };
    // black on white, then half blocks: the upper half is the top module, the lower half the one under it
    const char * UPPER = "\xE2\x96\x80";
    const char * LOWER = "\xE2\x96\x84";
    const char * FULL  = "\xE2\x96\x88";
    std::vector<std::string> lines;
    for (int y = 0; y < size + QUIET * 2; y += 2) {
        std::string line = "\033[30;47m";
        for (int x = 0; x < size + QUIET * 2; x++) {
            const bool top = dark(x, y), bottom = dark(x, y + 1);
            line += top && bottom ? FULL : top ? UPPER : bottom ? LOWER : " ";
        }
        lines.push_back(line + "\033[0m");
    }
    return lines;
}
