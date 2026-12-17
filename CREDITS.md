# De onde veio o Elo

## Código adaptado

[**Hermes Watch**](https://github.com/bruceleroyjr/hermes-watch/tree/a31cf3ceef8d37f7598214ce85b2dd64ace7fda9), de **bruceleroyjr**, foi o ponto de partida para ler o áudio do gravador do Zepp OS. O projeto original desenvolveu uma ponte de voz entre relógios Amazfit e o Hermes Agent.

O módulo [server/zepp_opus.py](server/zepp_opus.py) separa as funções `split_packets`, `packet_samples`, `_ogg_page` e `to_ogg` e a tabela de CRC do [arquivo original](https://github.com/bruceleroyjr/hermes-watch/blob/a31cf3ceef8d37f7598214ce85b2dd64ace7fda9/stt/stt_worker.py). Elas reúnem os pacotes de áudio em um fluxo Ogg Opus. O código veio de uma adaptação anterior para o Balance. Foi mantido o [texto MIT integral com o aviso de copyright](server/LICENSE-zepp-opus). Inclua esse arquivo ao redistribuir o módulo ou partes substanciais dele.

## Desenvolvimento do RNK Lab

O código e a arte originais do Elo estão sob a [licença MIT do RNK Lab](LICENSE). A licença do módulo de áudio foi preservada em separado.

O miniapp usa a experiência de um experimento anterior do RNK Lab para o transporte em blocos, a transferência de arquivos e a comunicação com o aplicativo Zepp. O Elo reaproveita parte desse código local, em especial [wire.js](zepp-app/shared/wire.js). O trabalho para o Balance inclui o fluxo de perguntas, os modos de conversa, a decodificação progressiva da gravação, o auxiliar Android e a interface do Elo.

O RNK Lab desenhou o robô, o visor, o sinal luminoso e os controles com formas vetoriais em [draw.cjs](tools/artwork/draw.cjs). O script usa [sharp](https://github.com/lovell/sharp) para gerar os PNGs do relógio. Os desenhos dispensam imagens de referência e fontes externas.

[**Muse Gadget SDK**](https://github.com/facebookincubator/muse-gadget-sdk/tree/5e011153dca517d7f75ac530ab868f083f38880d), da Meta, foi estudado em um experimento separado. O cliente do SDK, o pareamento da Meta e os modelos do Muse ficam fora desta distribuição. O Elo usa Hermes. O SDK tem [licença Apache 2.0](https://github.com/facebookincubator/muse-gadget-sdk/blob/5e011153dca517d7f75ac530ab868f083f38880d/LICENSE).

Outras referências consultadas nesse estudo incluem [Muse for Wear OS](https://github.com/willbilec/muse-for-wear-os), [MuseCompanionApp](https://github.com/Franzferdinan51/MuseCompanionApp) e [Portal Muse](https://github.com/wobsoriano/portal-muse). A revisão desta edição não identificou trechos coincidentes com esses três projetos.

## Projetos usados na instalação

- [Hermes Agent](https://github.com/NousResearch/hermes-agent), da Nous Research. O servidor importa módulos de uma instalação independente. Consulte a [licença da versão de referência](https://github.com/NousResearch/hermes-agent/blob/v1.0.4/LICENSE).
- [ZML](https://github.com/zepp-health/zml), da Zepp Health, versão 0.0.43, e [OkHttp](https://github.com/square/okhttp) 3.14.9 com [Okio](https://github.com/square/okio) 1.17.2, da Square. Os gerenciadores de pacotes baixam essas bibliotecas. Incluímos uma [cópia da Apache 2.0](licenses/Apache-2.0.txt) para referência.
- O servidor usa [aiohttp](https://github.com/aio-libs/aiohttp), [aiortc](https://github.com/aiortc/aiortc), [PyAV](https://github.com/PyAV-Org/PyAV), [NumPy](https://numpy.org/), [FFmpeg](https://ffmpeg.org/) e [faster-whisper](https://github.com/SYSTRAN/faster-whisper). Instale cada componente separadamente.

Este projeto é independente. Os nomes de produtos identificam compatibilidade e referências. Antes de distribuir um binário, verifique as licenças e avisos das versões efetivamente incluídas, inclusive dependências transitivas. Os pacotes produzidos para uso privado contêm chaves.
