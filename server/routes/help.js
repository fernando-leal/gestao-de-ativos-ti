'use strict';

const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const MarkdownIt = require('markdown-it');
const { ROOT } = require('../lib');
const { requireAuth, requirePasswordChanged } = require('../auth');

const router = express.Router();
const docs = path.join(ROOT, 'docs');
const markdown = new MarkdownIt({ html: false });

markdown.renderer.rules.heading_open = (tokens, index, options, env, renderer) => {
  const heading = tokens[index + 1].content;
  const anchor = heading.normalize('NFC').toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '').trim().replace(/\s+/g, '-');
  tokens[index].attrSet('id', anchor);
  return renderer.renderToken(tokens, index, options);
};

const renderImage = markdown.renderer.rules.image;
markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
  const image = tokens[index];
  const src = image.attrGet('src');
  if (/^imagens\/[\w-]+\.png$/.test(src)) image.attrSet('src', `/ajuda/${src}`);
  image.attrSet('loading', 'lazy');
  return renderImage(tokens, index, options, env, renderer);
};

router.use('/imagens', requireAuth, requirePasswordChanged, express.static(path.join(docs, 'imagens'), {
  cacheControl: false,
  index: false,
  setHeaders: (res) => res.setHeader('Cache-Control', 'private, no-cache'),
}));

router.get('/', (req, res, next) => {
  if (!req.user || req.user.must_change_password) return res.redirect('/');
  fs.readFile(path.join(docs, 'manual-do-usuario.md'), 'utf8', (error, source) => {
    if (error) return next(error);
    // O README técnico está disponível na pasta do projeto, não no sistema.
    const guide = markdown.render(source.replace(/\[([^\]]+)\]\(\.\.\/README\.md\)/g, '$1'));
    res.setHeader('Cache-Control', 'private, no-cache');
    res.type('html').send(`<!DOCTYPE html>
<html lang="pt-BR" data-theme="light">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Ajuda e manual · Gestão de Ativos de TI</title>
  <link rel="stylesheet" href="/css/app.css">
</head>
<body>
  <div class="help-page">
    <header class="help-bar">
      <a class="btn" href="/">← Voltar ao sistema</a>
      <a class="btn btn-ghost" href="#sumário">Ir ao sumário</a>
    </header>
    <main class="help-manual card">${guide}</main>
  </div>
</body>
</html>`);
  });
});

router.use((req, res) => res.sendStatus(404));

module.exports = router;
