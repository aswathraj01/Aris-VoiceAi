'use strict';

function localChatUrl(value) {
  const url = new URL(value);
  if (url.protocol !== 'http:' || !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
      url.username || url.password || url.pathname !== '/api/chat' || url.search || url.hash) {
    throw new Error('ARIS is configured to use a non-local model endpoint.');
  }
  return url;
}

function requireLocalModel(tags, name) {
  // Ollama cloud models use cloud suffixes and remote model metadata.
  const models = Array.isArray(tags?.models) ? tags.models : [];
  const match = models.find(model => model && (model.name === name || model.name === name + ':latest'));
  if (!match) throw new Error('Local model is not installed. Run: ollama pull ' + name);
  if (/cloud/i.test(name.split(':').at(-1)) || match.remote_model || match.remote_host ||
      !(Number(match.size) > 0) || !match.digest) {
    throw new Error('ARIS requires a downloaded local model, not a cloud-backed model.');
  }
  return match;
}

function selectModel(tags, explicit) {
  if (explicit) return requireLocalModel(tags, explicit).name;
  const primary = 'qwen3:8b';
  const fallback = 'qwen2.5-coder:7b';
  const useFallback = Array.isArray(tags?.models) &&
    !tags.models.some(m => m?.name === primary) && tags.models.some(m => m?.name === fallback);
  return requireLocalModel(tags, useFallback ? fallback : primary).name;
}

function allowTool(request, offline) {
  return !offline || !request || request.name === 'searchFiles';
}

function modelGuidance(error) {
  const message = String(error?.message || '');
  if (message.startsWith('Local model is not installed')) {
    return 'No matching local model. Install a model in Ollama or select a downloaded one. Local commands still work.';
  }
  if (message.includes('cloud-backed model')) {
    return 'This model is remote or incomplete. Choose a fully downloaded Ollama model. Local commands still work.';
  }
  if (message.startsWith('Local model returned')) {
    return 'The local model could not answer. Check the model in Ollama. Local commands still work.';
  }
  return 'Local Ollama is unavailable. Start Ollama and try again. Local commands still work.';
}

module.exports = { modelGuidance, localChatUrl, requireLocalModel, selectModel, allowTool };
