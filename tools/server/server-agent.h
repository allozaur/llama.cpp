#pragma once

#include <filesystem>
#include <string>
#include <vector>

struct common_params;
struct server_http_context;

bool server_agent_prepare(common_params & params);
// the agent's own files: sessions, paired devices and its lock, in ~/.llama/agent
std::filesystem::path server_agent_dir();
std::string server_agent_generate_key();
void server_agent_register(server_http_context & http, const common_params & params);

// the pairing banner: the link for this computer, one per address another device can use, and with qr a QR code of the first of those
// local_fragment and other_fragment carry separate single-use tokens so scanning the QR does not invalidate the link for this computer
// with no other address, the hint says how to get one
std::string server_agent_pairing_text(const std::string & local, const std::vector<std::string> & others,
                                      const std::string & local_fragment, const std::string & other_fragment,
                                      const std::string & hint, bool qr);
