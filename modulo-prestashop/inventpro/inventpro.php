<?php
/**
 * InventPro per AsteMagazine (PrestaShop 1.6).
 * Aggiunge al solo pannello di amministrazione il riquadro che riceve i lotti da InventPro.
 * Non crea tabelle, non modifica file del sito, non tocca le pagine pubbliche.
 */
if (!defined('_PS_VERSION_')) {
    exit;
}

class Inventpro extends Module
{
    public function __construct()
    {
        $this->name = 'inventpro';
        $this->tab = 'administration';
        $this->version = '1.0.3';
        $this->author = 'Pro.Ges.S. S.r.l.';
        $this->need_instance = 0;
        $this->ps_versions_compliancy = array('min' => '1.6', 'max' => '1.6.99.99');

        parent::__construct();

        $this->displayName = $this->l('InventPro');
        $this->description = $this->l('Riceve i lotti da InventPro nel pannello, senza usare il pulsante nei preferiti.');
        $this->confirmUninstall = $this->l('Senza il modulo servirà di nuovo il pulsante nei preferiti. Continuare?');
    }

    public function install()
    {
        return parent::install() && $this->registerHook('displayBackOfficeHeader');
    }

    public function hookDisplayBackOfficeHeader()
    {
        return '<script src="'.$this->_path.'views/js/inventpro.js?v='.$this->version.'" defer></script>';
    }
}
