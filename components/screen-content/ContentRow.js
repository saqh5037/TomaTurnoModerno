import { useEffect, useState } from 'react';
import {
  Badge,
  Box,
  Button,
  Flex,
  FormControl,
  FormErrorMessage,
  FormLabel,
  HStack,
  IconButton,
  Image,
  Input,
  InputGroup,
  InputRightAddon,
  Switch,
  Text,
  Tooltip,
  VStack
} from '@chakra-ui/react';
import { FaArrowDown, FaArrowUp, FaCheck, FaEdit, FaExchangeAlt, FaFilm, FaImage, FaTimes, FaTrash } from 'react-icons/fa';
import { SCREEN_CONTENT_LIMITS } from '../../lib/screenContent/contracts.js';
import { checkTitle, formatDuration, kindLabel, mediaUrl, parseImageSeconds } from '../../lib/screenContent/adminUi.js';

const L = SCREEN_CONTENT_LIMITS;

function Thumbnail({ item, onPreview }) {
  const url = mediaUrl(item);
  return (
    <Box
      as="button"
      type="button"
      onClick={() => onPreview(item)}
      aria-label={`Ver vista previa de ${item.title}`}
      w={{ base: '100%', md: '144px' }}
      maxW={{ base: '320px', md: '144px' }}
      flexShrink={0}
      sx={{ aspectRatio: '16 / 9' }}
      borderRadius="lg"
      overflow="hidden"
      bg="secondary.800"
      position="relative"
      _focusVisible={{ outline: '3px solid', outlineColor: 'primary.500', outlineOffset: '2px' }}
    >
      {item.kind === 'video' ? (
        <Box
          as="video"
          src={`${url}#t=0.1`}
          preload="metadata"
          muted
          playsInline
          w="100%"
          h="100%"
          objectFit="cover"
          pointerEvents="none"
          aria-hidden="true"
        />
      ) : (
        <Image src={url} alt="" loading="lazy" w="100%" h="100%" objectFit="cover" />
      )}
      <Box
        as={item.kind === 'video' ? FaFilm : FaImage}
        position="absolute"
        bottom={1}
        left={1}
        color="white"
        bg="blackAlpha.600"
        p="3px"
        boxSize="18px"
        borderRadius="md"
        aria-hidden="true"
      />
    </Box>
  );
}

function TitleEditor({ item, pending, onRename }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.title);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!editing) setDraft(item.title);
  }, [item.title, editing]);

  const cancel = () => {
    setEditing(false);
    setError(null);
  };
  const save = async () => {
    const checked = checkTitle(draft);
    if (!checked.ok) return setError(checked.error);
    if (checked.value === item.title) return cancel();
    if (await onRename(item, checked.value)) cancel();
  };

  if (!editing) {
    return (
      <HStack spacing={1} minW={0}>
        <Text fontWeight="bold" fontSize="lg" color="secondary.800" noOfLines={2} wordBreak="break-word">
          {item.title}
        </Text>
        <Tooltip label="Cambiar título">
          <IconButton
            icon={<FaEdit />}
            size="xs"
            variant="ghost"
            aria-label={`Cambiar título de ${item.title}`}
            onClick={() => setEditing(true)}
            isDisabled={pending}
          />
        </Tooltip>
      </HStack>
    );
  }

  return (
    <FormControl isInvalid={Boolean(error)}>
      <FormLabel htmlFor={`sc-title-${item.id}`} srOnly>
        Título
      </FormLabel>
      <HStack spacing={1}>
        <Input
          id={`sc-title-${item.id}`}
          size="sm"
          bg="white"
          value={draft}
          maxLength={L.titleMaxLength}
          autoFocus
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') save();
            if (event.key === 'Escape') cancel();
          }}
          isDisabled={pending}
        />
        <IconButton icon={<FaCheck />} size="sm" colorScheme="green" aria-label="Guardar título" onClick={save} isLoading={pending} />
        <IconButton icon={<FaTimes />} size="sm" variant="ghost" aria-label="Cancelar cambio de título" onClick={cancel} isDisabled={pending} />
      </HStack>
      <FormErrorMessage>{error}</FormErrorMessage>
    </FormControl>
  );
}

function ImageSecondsEditor({ item, defaultSeconds, pending, onSetSeconds }) {
  const saved = item.imageSeconds === null || item.imageSeconds === undefined ? '' : String(item.imageSeconds);
  const [draft, setDraft] = useState(saved);
  const [error, setError] = useState(null);

  useEffect(() => {
    setDraft(saved);
    setError(null);
  }, [saved]);

  const dirty = draft.trim() !== saved;
  const save = async () => {
    const checked = parseImageSeconds(draft);
    if (!checked.ok) return setError(checked.error);
    setError(null);
    await onSetSeconds(item, checked.value);
  };

  return (
    <FormControl isInvalid={Boolean(error)} w="auto">
      <FormLabel htmlFor={`sc-seconds-${item.id}`} fontSize="xs" color="secondary.600" mb={1}>
        Tiempo en pantalla
      </FormLabel>
      <HStack spacing={1}>
        <InputGroup size="sm" w="140px">
          <Input
            id={`sc-seconds-${item.id}`}
            type="number"
            inputMode="numeric"
            min={L.imageSecondsMin}
            max={L.imageSecondsMax}
            step={1}
            bg="white"
            value={draft}
            placeholder={String(defaultSeconds)}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && dirty) save();
            }}
            isDisabled={pending}
          />
          <InputRightAddon>s</InputRightAddon>
        </InputGroup>
        {dirty && (
          <Button size="sm" colorScheme="green" onClick={save} isLoading={pending}>
            Guardar
          </Button>
        )}
      </HStack>
      {error ? (
        <FormErrorMessage>{error}</FormErrorMessage>
      ) : (
        saved === '' && (
          <Text fontSize="xs" color="secondary.500" mt={1}>
            Usa el tiempo general ({defaultSeconds} s)
          </Text>
        )
      )}
    </FormControl>
  );
}

export default function ContentRow({
  item,
  index,
  total,
  defaultSeconds,
  pending,
  reordering,
  uploadBusy,
  highlighted,
  onMove,
  onToggle,
  onRename,
  onSetSeconds,
  onReplace,
  onDelete,
  onPreview
}) {
  const move = (delta) => {
    if (!reordering) onMove(index, delta);
  };
  const moveButton = (delta, icon, label) => (
    <IconButton
      icon={icon}
      size="sm"
      variant="outline"
      bg="white"
      aria-label={`${label} «${item.title}»`}
      onClick={() => move(delta)}
      isDisabled={delta < 0 ? index === 0 : index === total - 1}
      aria-disabled={reordering || undefined}
      cursor={reordering ? 'progress' : undefined}
    />
  );

  return (
    <Flex
      as="li"
      listStyleType="none"
      direction={{ base: 'column', md: 'row' }}
      align={{ base: 'stretch', md: 'center' }}
      gap={{ base: 3, md: 4 }}
      p={3}
      bg={item.active ? 'rgba(255, 255, 255, 0.9)' : 'rgba(241, 245, 249, 0.75)'}
      borderRadius="xl"
      border="2px solid"
      borderColor={highlighted ? 'primary.400' : item.active ? 'green.200' : 'secondary.200'}
      borderLeft="6px solid"
      borderLeftColor={item.active ? 'success' : 'secondary.300'}
      boxShadow={item.active ? 'md' : 'sm'}
      minW={0}
    >
      <Flex direction={{ base: 'row', md: 'column' }} align="center" gap={1} flexShrink={0}>
        {moveButton(-1, <FaArrowUp />, 'Subir')}
        <Text fontWeight="bold" color="secondary.700" minW="2.5ch" textAlign="center" aria-label={`Posición ${index + 1}`}>
          {index + 1}
        </Text>
        {moveButton(1, <FaArrowDown />, 'Bajar')}
      </Flex>

      <Box opacity={item.active ? 1 : 0.55} flexShrink={0}>
        <Thumbnail item={item} onPreview={onPreview} />
      </Box>

      <VStack align="stretch" spacing={2} flex="1" minW={0}>
        <TitleEditor item={item} pending={pending} onRename={onRename} />
        <HStack spacing={2} wrap="wrap">
          <Badge colorScheme={item.kind === 'video' ? 'purple' : 'blue'} borderRadius="md" px={2}>
            {kindLabel(item.kind)}
          </Badge>
          {item.kind === 'video' && (
            <Text fontSize="sm" color="secondary.600">
              Duración {formatDuration(item.durationMs)}
            </Text>
          )}
          <Badge colorScheme={item.active ? 'green' : 'gray'} borderRadius="md" px={2}>
            {item.active ? 'Se muestra' : 'Apagado'}
          </Badge>
        </HStack>
        {item.kind === 'image' && (
          <ImageSecondsEditor item={item} defaultSeconds={defaultSeconds} pending={pending} onSetSeconds={onSetSeconds} />
        )}
        {!item.active && (
          <Text fontSize="sm" color="orange.600">
            No aparece en la pantalla. Enciéndelo para incluirlo.
          </Text>
        )}
      </VStack>

      <Flex
        direction={{ base: 'row', md: 'column' }}
        align={{ base: 'center', md: 'flex-end' }}
        justify="space-between"
        gap={3}
        flexShrink={0}
        wrap="wrap"
      >
        <HStack spacing={2}>
          <Text as="label" htmlFor={`sc-active-${item.id}`} fontSize="sm" fontWeight="semibold" color="secondary.700" cursor="pointer">
            Mostrar
          </Text>
          <Switch
            id={`sc-active-${item.id}`}
            colorScheme="green"
            isChecked={item.active}
            onChange={() => onToggle(item)}
            isDisabled={pending}
          />
        </HStack>
        <HStack spacing={2}>
          <Button
            leftIcon={<FaExchangeAlt />}
            size="sm"
            variant="outline"
            bg="white"
            onClick={() => onReplace(item)}
            isDisabled={pending || uploadBusy}
            aria-label={`Reemplazar archivo de «${item.title}»`}
          >
            Reemplazar
          </Button>
          <IconButton
            icon={<FaTrash />}
            size="sm"
            colorScheme="red"
            aria-label={`Eliminar «${item.title}»`}
            onClick={() => onDelete(item)}
            isDisabled={pending}
          />
        </HStack>
      </Flex>
    </Flex>
  );
}
