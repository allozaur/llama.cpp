#pragma once

#include <string>
#include <vector>

// QR code of text (byte mode, low error correction, versions 1-10): modules[y][x], true is dark; empty when text is too long
// mask -1 picks the mask with the lowest penalty
std::vector<std::vector<bool>> server_qr_encode(const std::string & text, int mask = -1);

// the QR code as terminal lines, two module rows per line, dark on light whatever the terminal theme
std::vector<std::string> server_qr_lines(const std::string & text);
