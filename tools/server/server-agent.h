#pragma once

#include <filesystem>
#include <string>

struct common_params;
struct server_http_context;

bool server_agent_prepare(common_params & params);
// the agent's own files: sessions, paired devices and its lock, in ~/.llama/agent
std::filesystem::path server_agent_dir();
std::string server_agent_generate_key();
void server_agent_register(server_http_context & http, const common_params & params);
