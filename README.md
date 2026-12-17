# Elo no pulso

**Um robô que escuta, pensa e responde em português no Amazfit Balance.** Segure o Elo para fazer uma pergunta ao Hermes, solte para enviar e acompanhe a resposta pela voz ou pelas legendas.

![Simulação de um pedido no Balance. O Elo acena, levanta a mão para ouvir, acompanha uma luz enquanto espera, move a boca ao responder e mostra a conversa em texto.](docs/media/elo.gif)

*Simulação da interface, sem som. Os tempos da animação servem para leitura e não medem a latência.*

**[Baixar a demonstração interativa](https://github.com/rnklab/hermes-balance/releases/download/v0.11.0-preview.1/elo-0.11.0.html)** · [Instalar no Balance](docs/INSTALACAO.md) · [Ver limites e testes](#onde-o-projeto-parou) · [Créditos](CREDITS.md)

> [!IMPORTANT]
> **Experimento 01 do RNK Lab · 0.11.0 · MIT**
>
> Esta edição foi compilada e testada em simulação. **Falta validar o Elo em um relógio físico.** O alvo é o Balance de primeira geração com Zepp OS e celular Android. A instalação exige servidor próprio, acesso aos serviços de voz e compilação com seus dados. Não há instalador pronto.

## Experimente sem relógio

Use o botão de download acima e abra `elo-0.11.0.html` no navegador. O arquivo funciona localmente, sem conta, microfone, som ou rede. Se preferir, [consulte o HTML no repositório](docs/elo-0.11.0.html).

1. Toque em **▶ Cena** e veja o caminho de uma pergunta até a resposta em texto.
2. Compare **Fonemas** e **Volume**. Os dois botões repetem a mesma frase com o mesmo ritmo.
3. Abra **Ao vivo** para conhecer a escolha de microfone e saída de som. **Fala ao vivo** simula o retorno do celular.
4. Explore **Texto** e **Ajustes**. Você também pode tocar no próprio robô, segurar para falar ou usar os botões da tela redonda.

## Uma pergunta ou uma conversa?

| No relógio | Como usar | O que acontece |
| --- | --- | --- |
| **Pedido** | Toque em **Pedido** e depois em **Enviar**, ou segure o robô e solte. | O Balance grava uma pergunta de até 18 s. O servidor transcreve, pede uma resposta de texto e prepara a leitura em voz alta. |
| **Auto** | Fale e faça uma pausa. Se aparecer **Toque em Enviar**, conclua manualmente. | O servidor procura silêncio durante a gravação. Alguns firmwares só liberam o arquivo depois que a gravação termina. |
| **Ao vivo → Balance** | Fale quando aparecer **No pulso · ouvindo**. Use **Enviar** para concluir sem esperar a pausa. | Microfone e alto-falante do relógio se alternam. Depois da resposta, o Elo volta a ouvir. **Pular** interrompe a reprodução e passa à próxima pergunta. |
| **Ao vivo → POCO** | Prepare o aplicativo **Elo Live** no Android e inicie a conversa no relógio. | O celular capta e reproduz a voz. O Balance mostra o robô, as legendas e os controles. POCO é o nome usado na interface para o celular. |

| Onde falar e ouvir | Conversa em texto | Animação |
| :---: | :---: | :---: |
| [![Escolha de áudio no Balance ou no POCO](docs/media/audio.png)](docs/media/audio.png) | [![Histórico com trechos de Pedido e Ao vivo](docs/media/texto.png)](docs/media/texto.png) | [![Ajustes de quadros por segundo, boca e repouso](docs/media/ajustes.png)](docs/media/ajustes.png) |

**Texto** abre uma lista rolável com até 12 trocas recentes na memória do aplicativo. A troca mais nova aparece primeiro. Quando a resposta escrita é longa, o histórico também pode mostrar uma versão falada diferente. É uma tela de leitura, sem teclado para escrever mensagens. Em **Pedido**, respostas acima de 500 bytes em UTF-8 ficam disponíveis só em texto.

> [!WARNING]
> Durante uma conversa ao vivo, abrir **Texto** pode manter o microfone ativo. **Voltar** retorna à tela do robô. Use **Encerrar** para finalizar a conversa.

### Por que o celular pode responder antes?

No **Balance**, o Zepp transporta a gravação pelo celular. No modo ao vivo, o servidor tenta processar trechos enquanto você fala. Na volta, o relógio ainda precisa receber o arquivo MP3 e iniciar o reprodutor. Só então a boca começa a se mover.

No **POCO**, o auxiliar Android transmite e toca o áudio em pequenos blocos. A voz pode começar antes de a resposta terminar de chegar. O telefone assume **tanto o microfone quanto o som**. Essa opção dispensa a transferência de um MP3 completo para o relógio.

O celular tende a reduzir a espera, mas ainda faltam medições comparáveis nos aparelhos. Rede, firmware, tempo de geração da voz e estado do Android influenciam o resultado. O [roteiro de comparação](docs/INSTALACAO.md#6-comparar-a-espera) mede do fim da sua fala até o primeiro som da resposta.

## Como o Elo se expressa

Em repouso, o Elo flutua e pisca. Um toque breve faz o robô acenar. Quando escuta, ele inclina a cabeça e leva a mão ao lado do rosto. Enquanto o pedido viaja, duas luzes percorrem a borda. Ao pensar, ele acompanha uma pequena esfera entre as mãos. A luz fica laranja durante a preparação da voz.

![Comparação animada da mesma fala simulada. À esquerda, formatos de boca estimados pelas letras e pela intensidade. À direita, abertura guiada pelo volume.](docs/media/boca.gif)

| Ajuste da boca | Como funciona |
| --- | --- |
| **Fonemas** | Para o áudio reproduzido no Balance, o servidor combina a transcrição, os intervalos disponíveis e a intensidade em janelas de 40 ms. O relógio escolhe entre 20 desenhos de boca. Os formatos são aproximações visuais do português. |
| **Volume** | Na reprodução de um arquivo, a boca alterna entre repouso e dois graus de abertura conforme a intensidade. As letras deixam de influenciar o formato. |

Na **fala pelo celular**, a animação usa os níveis de áudio que chegam ao relógio. Em **Fonemas**, também considera as últimas letras recebidas. A sincronização é aproximada e pode ficar atrás do som. O GIF compara a reprodução de um arquivo com uma sequência fictícia de movimentos.

Na engrenagem, escolha **12, 16, 20 ou 24 fps** e, em repouso, **Flutuar** ou **Só piscar**. A taxa escolhida é uma meta. O desempenho real depende do relógio.

## Onde o projeto parou

| Etapa | Situação |
| --- | --- |
| Interface e movimento | Simulados com a arte e o código do relógio. A demonstração contém falas fictícias. |
| Compilação | Miniapp Zepp e APK de depuração compilados com configuração de teste. |
| Áudio e comunicação | Testes locais com áudio sintético, envio em blocos, detecção de pausa e retorno de áudio pelo próprio computador. |
| Uso no pulso | Uma versão anterior da integração foi usada em aparelhos. A edição do Elo, com configuração e autenticação próprias, ainda aguarda validação completa. |
| Outros modelos | O manifesto cobre o Balance original, tela 480 × 480 e API Zepp OS 3.7. Outros relógios podem exigir adaptações de tela, gravação e reprodução. |

O Elo usa um perfil dedicado do **Hermes Agent**, com acesso a texto e voz por assinatura compatível. Cada **Pedido** é independente. O histórico visível no relógio não é enviado como memória a cada pedido. Esta edição não executa tarefas externas, não acessa seus outros chats e não inclui integração com Muse ou OpenClaw.

As conversas ao vivo têm limite de cerca de três minutos. No Balance, o aplicativo também limita a sessão a 12 turnos e verifica o tempo entre as respostas. Falhas de conexão e inatividade podem encerrar a sessão antes.

**O que falta conferir em aparelhos** · Gravação durante a fala, reprodução até a última palavra, sincronização da boca, atraso nas duas rotas, comportamento com o celular bloqueado e desligamento do microfone ao encerrar.

## Instalação e privacidade

Comece pelo [guia de instalação](docs/INSTALACAO.md). Você vai precisar de um Balance com Zepp no Android, conta de desenvolvedor Zepp, servidor Linux com Hermes, Tailscale e acesso compatível ao provedor de voz. O auxiliar **Elo Live** só é necessário para a rota de áudio pelo celular.

O servidor é seu, mas o processamento pode envolver serviços externos. **Mantenha as chaves e os pacotes compilados em privado.** Leia [como o áudio e o texto são tratados](SECURITY.md) antes de conectar a conta.

## Se quiser contribuir

Este é um projeto de tempo livre, sem calendário de lançamentos ou garantia de suporte. Conseguir rodar em outro relógio já seria uma contribuição útil.

- [Conte como foi o teste](https://github.com/rnklab/hermes-balance/issues/new) com o modelo, a versão do Zepp OS, o celular, o modo usado e o que precisou mudar. Use uma frase fictícia e omita dados pessoais, áudios, códigos e chaves.
- Se adaptou a interface ou corrigiu um problema, envie uma alteração por **pull request**. Uma imagem da simulação ou um relato do teste no aparelho ajuda a reproduzir o resultado.

<details>
<summary><strong>Rodar os testes, personalizar o robô e recriar os GIFs</strong></summary>

Na raiz do projeto, use Node.js, um ambiente virtual com Python compatível com as dependências e FFmpeg com libopus no PATH. A versão de referência dos testes de áudio é Python 3.14.

```console
node tests/watch.mjs
node tests/demo.mjs
python -m pip install -r requirements-test.txt
python -B -P tests/offline.py
```

Para gerar a versão atual do simulador, execute `node tests/preview.mjs` e abra `demo.html`. A [cópia para download](docs/elo-0.11.0.html) é um retrato da versão 0.11.0.

Para mudar a aparência, edite [draw.cjs](tools/artwork/draw.cjs). As [imagens do Balance](zepp-app/assets/balance) já estão prontas para uso. Os gestos ficam em [scene.js](zepp-app/page/scene.js) e a sincronização da boca em [audio.py](server/audio.py), [motion.js](zepp-app/motion.js) e [index.js](zepp-app/page/index.js).

```console
npm ci --prefix tools/artwork
npm run generate --prefix tools/artwork
node tests/preview.mjs
```

Para refazer a mídia desta página, instale as ferramentas opcionais e execute o gerador. Ele captura o simulador local com dados fictícios. O resultado pode variar conforme as fontes e versões do sistema.

```console
python -m pip install playwright
python -m playwright install chromium
python tools/readme.py
```

Antes de incluir arquivos gerados, confira as imagens e o HTML, revise as assinaturas de mídia em [check_release.py](tools/check_release.py) e verifique o índice com `python tools/check_release.py`.

</details>

## Créditos e licença

O tratamento dos pacotes Opus foi adaptado do [Hermes Watch](https://github.com/bruceleroyjr/hermes-watch), de **bruceleroyjr**. Preservamos a [licença MIT original](server/LICENSE-zepp-opus). O projeto também usa o [Hermes Agent](https://github.com/NousResearch/hermes-agent), da Nous Research. Veja os [créditos por componente](CREDITS.md).

O código e as ilustrações originais do Elo são distribuídos sob a [licença MIT](LICENSE). Você pode adaptar, compartilhar e comercializar cópias, preservando o aviso de autoria e a licença. Mantenha também o aviso do Hermes Watch ao reutilizar o módulo de áudio. Os serviços de voz e as dependências externas têm termos próprios.
