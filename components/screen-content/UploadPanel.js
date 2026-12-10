import { useRef, useState } from 'react';
import {
  Alert,
  AlertDescription,
  AlertIcon,
  Box,
  Button,
  Flex,
  FormControl,
  FormHelperText,
  FormLabel,
  HStack,
  Input,
  Progress,
  Text,
  VStack
} from '@chakra-ui/react';
import { FaCloudUploadAlt, FaFilm, FaImage, FaTimes } from 'react-icons/fa';
import { SCREEN_CONTENT_LIMITS } from '../../lib/screenContent/contracts.js';
import {
  acceptFor,
  formatBytes,
  kindLabel,
  precheckFile,
  titleFromFileName,
  uploadRulesText
} from '../../lib/screenContent/adminUi.js';
import SectionCard from './SectionCard';

export function UploadProgress({ upload, onCancel }) {
  const processing = upload.progress >= 1;
  const percent = Math.round(upload.progress * 100);
  return (
    <VStack align="stretch" spacing={3} aria-live="polite">
      <Text fontSize="sm" color="secondary.700" noOfLines={2} wordBreak="break-word">
        {upload.replaceTitle
          ? `Reemplazando el archivo de «${upload.replaceTitle}» con «${upload.fileName}»`
          : `Subiendo «${upload.fileName}»`}
      </Text>
      <Progress
        value={percent}
        isIndeterminate={processing}
        colorScheme="blue"
        size="md"
        borderRadius="full"
        aria-label="Avance de la carga"
      />
      <Flex justify="space-between" align="center" gap={3} wrap="wrap">
        <Text fontSize="sm" color="secondary.600">
          {processing ? 'Revisando el archivo, un momento…' : `${percent} % enviado`}
        </Text>
        <Button leftIcon={<FaTimes />} size="sm" variant="outline" colorScheme="red" onClick={onCancel}>
          Cancelar
        </Button>
      </Flex>
    </VStack>
  );
}

/** `upload` is the running new upload; `blocked` is true while a replacement is uploading. */
export default function UploadPanel({ upload, blocked, onUpload, onCancel }) {
  const inputRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [title, setTitle] = useState('');
  const [error, setError] = useState(null);
  const [dragging, setDragging] = useState(false);
  const busy = Boolean(upload);

  const pick = (file) => {
    if (!file) return;
    const check = precheckFile(file);
    if (!check.ok) {
      setSelected(null);
      setError(check.error);
      return;
    }
    setError(null);
    setSelected({ file, mimeType: check.mimeType, kind: check.kind });
    setTitle(titleFromFileName(file.name));
  };

  const clear = () => {
    setSelected(null);
    setTitle('');
    setError(null);
    if (inputRef.current) inputRef.current.value = '';
  };

  const handleUpload = async () => {
    const trimmed = title.trim();
    const uploaded = await onUpload({
      file: selected.file,
      mimeType: selected.mimeType,
      title: trimmed || titleFromFileName(selected.file.name)
    });
    if (uploaded) clear();
  };

  const onDrop = (event) => {
    event.preventDefault();
    setDragging(false);
    if (!busy && !blocked) pick(event.dataTransfer?.files?.[0]);
  };

  return (
    <SectionCard icon={FaCloudUploadAlt} title="Subir contenido" accent="linear-gradient(135deg, #10b981 0%, #059669 100%)">
      <input
        ref={inputRef}
        type="file"
        accept={acceptFor()}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => pick(event.target.files?.[0])}
      />

      {busy ? (
        <UploadProgress upload={upload} onCancel={onCancel} />
      ) : selected ? (
        <VStack align="stretch" spacing={4}>
          <HStack spacing={3} p={3} bg="white" borderRadius="lg" border="1px solid" borderColor="secondary.200" minW={0}>
            <Box as={selected.kind === 'video' ? FaFilm : FaImage} color="primary.500" fontSize="xl" flexShrink={0} aria-hidden="true" />
            <Box minW={0} flex="1">
              <Text fontWeight="semibold" color="secondary.800" noOfLines={1} wordBreak="break-all">
                {selected.file.name}
              </Text>
              <Text fontSize="sm" color="secondary.600">
                {kindLabel(selected.kind)} · {formatBytes(selected.file.size)}
              </Text>
            </Box>
          </HStack>
          <FormControl>
            <FormLabel htmlFor="sc-upload-title" fontSize="sm" fontWeight="semibold" color="secondary.700">
              Título
            </FormLabel>
            <Input
              id="sc-upload-title"
              value={title}
              maxLength={SCREEN_CONTENT_LIMITS.titleMaxLength}
              onChange={(event) => setTitle(event.target.value)}
              bg="white"
            />
            <FormHelperText>Sirve para identificarlo en esta lista; no aparece en la pantalla.</FormHelperText>
          </FormControl>
          <Flex gap={3} justify="flex-end" wrap="wrap">
            <Button variant="outline" size="sm" onClick={clear}>
              Elegir otro
            </Button>
            <Button leftIcon={<FaCloudUploadAlt />} variant="gradient" size="sm" onClick={handleUpload} isDisabled={blocked}>
              Subir archivo
            </Button>
          </Flex>
        </VStack>
      ) : (
        <Box
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={onDrop}
          border="2px dashed"
          borderColor={dragging ? 'primary.500' : 'secondary.300'}
          bg={dragging ? 'primary.50' : 'rgba(255, 255, 255, 0.6)'}
          borderRadius="xl"
          p={{ base: 4, md: 6 }}
          textAlign="center"
          transition="all 0.2s ease"
        >
          <VStack spacing={3}>
            <Box as={FaCloudUploadAlt} fontSize="3xl" color="primary.500" aria-hidden="true" />
            <Text color="secondary.700" fontWeight="medium">
              Arrastra aquí un video o una imagen
            </Text>
            <Button size="sm" variant="gradient" onClick={() => inputRef.current?.click()} isDisabled={blocked}>
              Elegir archivo
            </Button>
            <Text fontSize="sm" color="secondary.500">
              {blocked ? 'Espera a que termine el reemplazo que está en curso.' : uploadRulesText()}
            </Text>
          </VStack>
        </Box>
      )}

      {error && (
        <Alert status="error" mt={4} borderRadius="lg" fontSize="sm">
          <AlertIcon />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <Text fontSize="xs" color="secondary.500" mt={4}>
        Los archivos nuevos quedan apagados. Enciéndelos en la lista para que aparezcan en la pantalla.
      </Text>
    </SectionCard>
  );
}
