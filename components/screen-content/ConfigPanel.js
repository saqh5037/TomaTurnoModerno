import { useEffect, useState } from 'react';
import {
  Box,
  Button,
  Flex,
  FormControl,
  FormErrorMessage,
  FormHelperText,
  FormLabel,
  Heading,
  Input,
  InputGroup,
  InputRightAddon,
  Switch,
  Text,
  VStack
} from '@chakra-ui/react';
import { FaCog, FaSave } from 'react-icons/fa';
import { SCREEN_CONTENT_LIMITS } from '../../lib/screenContent/contracts.js';
import { checkConfigDraft, configToDraft, isConfigDirty } from '../../lib/screenContent/adminUi.js';
import { saveConfig } from './api';
import SectionCard from './SectionCard';

const L = SCREEN_CONTENT_LIMITS;

function SecondsField({ id, label, helper, value, error, min, max, onChange, isDisabled }) {
  return (
    <FormControl isInvalid={Boolean(error)} isDisabled={isDisabled}>
      <FormLabel htmlFor={id} fontSize="sm" fontWeight="semibold" color="secondary.700">
        {label}
      </FormLabel>
      <InputGroup size="md" maxW="200px">
        <Input
          id={id}
          type="number"
          inputMode="numeric"
          min={min}
          max={max}
          step={1}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          bg="white"
        />
        <InputRightAddon>segundos</InputRightAddon>
      </InputGroup>
      {error ? <FormErrorMessage>{error}</FormErrorMessage> : <FormHelperText>{helper}</FormHelperText>}
    </FormControl>
  );
}

export default function ConfigPanel({ config, onSaved, onFailure }) {
  const [draft, setDraft] = useState(() => configToDraft(config));
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);

  useEffect(() => {
    setDraft(configToDraft(config));
    setShowErrors(false);
  }, [config]);

  const checked = checkConfigDraft(draft);
  const errors = showErrors && !checked.ok ? checked.errors : {};
  const dirty = isConfigDirty(draft, config);
  const update = (field) => (value) => setDraft((current) => ({ ...current, [field]: value }));

  const handleSave = async () => {
    if (!checked.ok) {
      setShowErrors(true);
      return;
    }
    setSaving(true);
    try {
      const saved = await saveConfig(checked.value);
      onSaved(saved);
    } catch (error) {
      onFailure(error, 'No se guardó la configuración');
    } finally {
      setSaving(false);
    }
  };

  return (
    <SectionCard icon={FaCog} title="Configuración general" accent="linear-gradient(135deg, #4F7DF3 0%, #6B73FF 100%)">
      <VStack align="stretch" spacing={5}>
        <Flex
          align="center"
          justify="space-between"
          gap={4}
          p={3}
          borderRadius="lg"
          border="1px solid"
          bg={draft.enabled ? 'green.50' : 'orange.50'}
          borderColor={draft.enabled ? 'green.200' : 'orange.200'}
        >
          <Box minW={0}>
            <Text as="label" htmlFor="sc-enabled" fontWeight="semibold" color="secondary.800" cursor="pointer">
              Mostrar contenido en la pantalla
            </Text>
            <Text fontSize="sm" color="secondary.600">
              {draft.enabled
                ? 'Encendido: la pantalla muestra los videos e imágenes activos cuando no hay llamados.'
                : 'Apagado: la pantalla muestra los consejos de siempre.'}
            </Text>
          </Box>
          <Switch
            id="sc-enabled"
            size="lg"
            colorScheme="green"
            isChecked={draft.enabled}
            isDisabled={saving}
            onChange={(event) => update('enabled')(event.target.checked)}
          />
        </Flex>

        <Flex gap={5} direction={{ base: 'column', md: 'row' }}>
          <SecondsField
            id="sc-grace"
            label="Espera después del último llamado"
            helper={`Tiempo antes de volver a mostrar contenido (de ${L.graceSecondsMin} a ${L.graceSecondsMax}).`}
            value={draft.graceSeconds}
            error={errors.graceSeconds}
            min={L.graceSecondsMin}
            max={L.graceSecondsMax}
            onChange={update('graceSeconds')}
            isDisabled={saving}
          />
          <SecondsField
            id="sc-image-seconds"
            label="Tiempo de cada imagen"
            helper={`Se usa cuando una imagen no tiene su propio tiempo (de ${L.imageSecondsMin} a ${L.imageSecondsMax}).`}
            value={draft.defaultImageSeconds}
            error={errors.defaultImageSeconds}
            min={L.imageSecondsMin}
            max={L.imageSecondsMax}
            onChange={update('defaultImageSeconds')}
            isDisabled={saving}
          />
        </Flex>

        <Flex align="center" justify="space-between" gap={3} wrap="wrap">
          <Text fontSize="sm" color={dirty ? 'orange.600' : 'secondary.500'} aria-live="polite">
            {dirty ? 'Tienes cambios sin guardar.' : 'Sin cambios pendientes.'}
          </Text>
          <Button
            leftIcon={<FaSave />}
            variant="gradient"
            size="sm"
            onClick={handleSave}
            isLoading={saving}
            loadingText="Guardando"
            isDisabled={!dirty}
          >
            Guardar configuración
          </Button>
        </Flex>
      </VStack>
    </SectionCard>
  );
}
